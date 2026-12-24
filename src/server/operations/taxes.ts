import { z } from 'zod';
import { toCents } from '../../shared/money.ts';
import { buildPacket, type PreparedPacket, packetText } from '../../shared/packet.ts';
import {
  COUNTIES,
  COUNTY_IDS,
  type CountyHome,
  type CountyId,
  PROTEST_STATUSES,
  type PropertyTaxes,
  type ProtestStatus,
  type PublicHome,
  type TaxOverview,
} from '../../shared/taxes.ts';
import type { ClusterContext } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import { accountRead, clusterChange, clusterRead } from '../operation.ts';
import { summarize } from '../taxes/case.ts';
import { rememberChecks } from '../taxes/checks.ts';
import { nextSeason } from '../taxes/deadline.ts';
import { findHome } from '../taxes/match.ts';
import { findByAccount, findCandidates } from '../taxes/parcels.ts';
import { toPublic } from '../taxes/public-check.ts';
import {
  readRolls,
  readTaxes,
  SELECT_TAX_PROPERTY,
  type TaxProperty,
  toWholeDollars,
} from '../taxes/standing.ts';
import { date, id, line, paragraph, positivePrice, year } from './fields.ts';
import { assignments, clusterOf, insertValues, type Row, withoutUndefined } from './sql.ts';

const today = date.optional().describe("The person's own date. Leave out to use UTC.");
const account = line(30).describe('The account number in the county records, such as R123456 or 123456');
const localTime = z.iso
  .datetime({ local: true, precision: -1, error: 'Use a date and time such as 2027-06-14T09:30' })
  .refine((value) => !value.endsWith('Z'), 'Use the local time, without a Z');

const protestFields = {
  noticeDate: date
    .nullable()
    .optional()
    .describe('The date printed on the notice of appraised value. It can move the deadline'),
  noticeValue: positivePrice
    .nullable()
    .optional()
    .describe('The market value on that notice, in dollars as text'),
  opinionValue: positivePrice
    .nullable()
    .optional()
    .describe('What the owner says it should be. Leave out to ask for what similar homes say'),
  notes: paragraph.nullable().optional(),
};

const updateFields = {
  ...protestFields,
  status: z
    .enum(PROTEST_STATUSES)
    .optional()
    .describe('filed only when the owner says they sent it, and hearing once there is a date for one'),
  filedOn: date.nullable().optional(),
  hearingAt: localTime
    .nullable()
    .optional()
    .describe('Local date and time on the letter, such as 2027-06-14T09:30'),
  resultValue: positivePrice.nullable().optional().describe('The market value after the protest'),
};

type ProtestFields = z.infer<z.ZodObject<typeof updateFields>>;

const cents = (amount: string | null | undefined) => (typeof amount === 'string' ? toCents(amount) : amount);

function toColumns(fields: ProtestFields): Row {
  return withoutUndefined({
    status: fields.status,
    notice_date: fields.noticeDate,
    notice_value_cents: cents(fields.noticeValue),
    opinion_value_cents: cents(fields.opinionValue),
    filed_on: fields.filedOn,
    hearing_at: fields.hearingAt,
    result_value_cents: cents(fields.resultValue),
    notes: fields.notes,
  });
}

const dayOf = (ctx: ClusterContext, given: string | undefined): string =>
  given ?? ctx.now.toISOString().slice(0, 10);

async function taxesOf(ctx: ClusterContext, propertyId: string, day: string): Promise<PropertyTaxes> {
  const [property, rolls] = await Promise.all([
    ctx.db
      .prepare(`${SELECT_TAX_PROPERTY} WHERE p.id = ? AND p.cluster_id = ?`)
      .bind(propertyId, ctx.clusterId)
      .first<TaxProperty>(),
    readRolls(ctx.counties),
  ]);
  if (!property) throw notFound('property');
  const [taxes] = await readTaxes(ctx.counties, rolls, [property], day);
  if (!taxes) throw notFound('property');
  return taxes;
}

function countyData(ctx: ClusterContext): D1Database {
  if (!ctx.counties)
    throw new AppError('unavailable', "This ypuf has no county data yet, so it can't look up homes.");
  return ctx.counties;
}

/** Changes one setting and keeps the other. */
function saveSetting(ctx: ClusterContext, propertyId: string, settings: Row): D1PreparedStatement {
  const { set, values } = assignments({ ...settings, updated_at: ctx.now.toISOString() });
  const columns = Object.keys(settings);
  return ctx.db
    .prepare(
      `INSERT INTO tax_settings (property_id, cluster_id, ${columns.join(', ')}, updated_at)
       SELECT id, cluster_id, ${columns.map(() => '?').join(', ')}, ? FROM properties WHERE id = ? AND cluster_id = ?
       ON CONFLICT (property_id) DO UPDATE SET ${set}`,
    )
    .bind(...values, propertyId, ctx.clusterId, ...values);
}

const NO_CASE = {
  fair: "Similar homes are valued the same or higher, so there's nothing to put in a packet.",
  capped:
    "A cap already keeps this home's taxable value below what similar homes say, so a protest would save nothing this year.",
  unknown: "There aren't enough similar homes in the county's records to make a case.",
};

async function ownerNames(ctx: ClusterContext, propertyId: string): Promise<string[]> {
  const { results } = await ctx.db
    .prepare(
      `SELECT o.name FROM property_owners po JOIN owners o ON o.id = po.owner_id
       WHERE po.property_id = ? AND po.cluster_id = ? ORDER BY po.share_basis_points DESC, o.name`,
    )
    .bind(propertyId, ctx.clusterId)
    .all<{ name: string }>();
  return results.map(({ name }) => name);
}

async function preparePacket(ctx: ClusterContext, propertyId: string, day: string): Promise<PreparedPacket> {
  const [taxes, owners] = await Promise.all([taxesOf(ctx, propertyId, day), ownerNames(ctx, propertyId)]);
  const taxCase = taxes.case;
  if (!taxCase) throw new AppError('conflict', 'First choose which home this is in the county records.');
  const { verdict, closeness, opinion } = taxCase;
  if (verdict !== 'protest' && verdict !== 'small') throw new AppError('conflict', NO_CASE[verdict]);
  if (!closeness || opinion === null) throw new AppError('conflict', NO_CASE.unknown);
  const protest = taxes.protests.find((one) => one.taxYear === taxCase.home.taxYear);
  const asking = protest?.opinionValue ? toWholeDollars(protest.opinionValue) : opinion;
  const packet = buildPacket({ ...taxCase, closeness, opinion, asking, owners });
  return { ...packet, text: packetText(packet), isPractice: !(taxes.season?.isOpen || protest?.filedOn) };
}

interface ProtestBefore {
  taxYear: number;
  street: string;
  status: ProtestStatus;
}

export const taxOperations = [
  clusterRead({
    name: 'list_tax_cases',
    description:
      "Where each rental stands on property tax: the county's value, what similar homes say it should be, whether a protest is worth it, the deadline, and what it could save. Covers Travis and Williamson counties in Texas. County values are whole dollars, as numbers. Savings are estimates.",
    input: z.strictObject({ clusterId: id, today }),
    role: 'viewer',
    findCluster: async (_db, input) => input.clusterId,
    async read(ctx, input): Promise<TaxOverview> {
      const day = dayOf(ctx, input.today);
      const [{ results }, rolls] = await Promise.all([
        ctx.db
          .prepare(`${SELECT_TAX_PROPERTY} WHERE p.cluster_id = ? ORDER BY p.created_at, p.rowid`)
          .bind(ctx.clusterId)
          .all<TaxProperty>(),
        readRolls(ctx.counties),
      ]);
      const taxes = await readTaxes(ctx.counties, rolls, results, day);
      const properties = taxes.map((one) => ({ ...one, case: one.case && summarize(one.case) }));
      await rememberChecks(ctx.db, rolls, properties, ctx.now);
      return { rolls, nextSeason: nextSeason(day), properties };
    },
  }),

  clusterRead({
    name: 'get_tax_case',
    description:
      "One rental's property tax case, with every comparable home and the math. Each adjusted value is this home's land value plus its living area times what the county puts on a square foot of the other building. The opinion of value is the median of those, as Texas Tax Code 41.43(b)(3) asks. verdict fair means don't protest on this ground. When match is choose, ask the owner which home it is and use link_county_record.",
    input: z.strictObject({ propertyId: id, today }),
    role: 'viewer',
    findCluster: (db, input) => clusterOf(db, 'properties', input.propertyId),
    read: (ctx, input): Promise<PropertyTaxes> => taxesOf(ctx, input.propertyId, dayOf(ctx, input.today)),
  }),

  clusterRead({
    name: 'get_protest_packet',
    description:
      "The notice of protest and its evidence, ready to sign, as text and as data. Nothing is sent: the owner files it with the county themselves. isPractice means that year's deadline has passed.",
    input: z.strictObject({ propertyId: id, today }),
    role: 'viewer',
    findCluster: (db, input) => clusterOf(db, 'properties', input.propertyId),
    read: (ctx, input): Promise<PreparedPacket> =>
      preparePacket(ctx, input.propertyId, dayOf(ctx, input.today)),
  }),

  accountRead({
    name: 'look_up_address',
    description:
      "See what the county's records say about an address before adding it with create_property: the kind of building, its size, and the year it was built. Only for counties this ypuf has records of. An empty list means there is nothing to go by, or that several homes share the address.",
    input: z.strictObject({ street: line(200), zip: z.string().regex(/^\d{5}(-\d{4})?$/) }),
    async read(ctx, address): Promise<PublicHome[]> {
      if (!ctx.counties) return [];
      const [candidates = []] = await findCandidates(ctx.counties, [address]);
      const found = findHome(address, candidates);
      return found.kind === 'matched' ? [toPublic(found.home)] : [];
    },
  }),

  clusterRead({
    name: 'find_county_record',
    description:
      "Search the county's homes for a rental, by the address the county uses or by account number. Without either, it uses the property's own address.",
    input: z.strictObject({
      propertyId: id,
      street: line(200).optional(),
      zip: z
        .string()
        .regex(/^\d{5}$/)
        .optional(),
      account: account.optional(),
    }),
    role: 'viewer',
    findCluster: (db, input) => clusterOf(db, 'properties', input.propertyId),
    async read(ctx, input): Promise<CountyHome[]> {
      const counties = countyData(ctx);
      if (input.account !== undefined) {
        const asked = input.account.toUpperCase();
        return (
          await findByAccount(
            counties,
            COUNTY_IDS.map((county) => ({ county, account: asked })),
          )
        ).flat();
      }
      const property = await ctx.db
        .prepare('SELECT street, zip FROM properties WHERE id = ? AND cluster_id = ?')
        .bind(input.propertyId, ctx.clusterId)
        .first<{ street: string; zip: string }>();
      if (!property) throw notFound('property');
      const address = { street: input.street ?? property.street, zip: input.zip ?? property.zip };
      const [candidates = []] = await findCandidates(counties, [address]);
      const found = findHome(address, candidates);
      if (found.kind === 'matched') return [found.home];
      return found.kind === 'choose' ? found.choices : [];
    },
  }),

  clusterChange({
    name: 'link_county_record',
    description:
      "Say which home in the county's records a rental is, when its address wasn't enough. Send null to go by the address again.",
    input: z.strictObject({
      propertyId: id,
      record: z.strictObject({ county: z.enum(COUNTY_IDS), account }).nullable(),
    }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'properties', input.propertyId),
    access: 'write',
    async change(ctx, { propertyId, record }) {
      const home = record && (await findCountyHome(ctx, record));
      return {
        statements: [
          saveSetting(ctx, propertyId, {
            county: home?.county ?? null,
            county_account: home?.account ?? null,
          }),
        ],
        refused: notFound('property'),
        summary: home
          ? `Match a property to ${COUNTIES[home.county].name} County account ${home.account}`
          : 'Match a property to the county by its address',
        targetId: propertyId,
        result: { id: propertyId },
      };
    },
  }),

  clusterChange({
    name: 'set_tax_rate',
    description:
      'Set what a rental pays in property tax on each $100 of value, all taxing units together, such as 1.98. It is on the tax bill. It makes the savings estimate better. Send null for the usual rate.',
    input: z.strictObject({
      propertyId: id,
      taxRate: z.number().min(0.1).max(10).nullable().describe('Dollars for each $100 of value'),
    }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'properties', input.propertyId),
    access: 'write',
    async change(ctx, { propertyId, taxRate }) {
      return {
        statements: [saveSetting(ctx, propertyId, { tax_rate: taxRate })],
        refused: notFound('property'),
        summary:
          taxRate === null ? 'Go back to the usual tax rate' : `Set a tax rate of $${taxRate} per $100`,
        targetId: propertyId,
        result: { id: propertyId },
      };
    },
  }),

  clusterChange({
    name: 'set_tax_payer',
    description:
      'Say who pays the property tax on a rental: the owner, or their lender out of escrow. When the lender does, ypuf stops adding a property tax bill each fall and takes away the one that has no amount yet.',
    input: z.strictObject({ propertyId: id, lenderPays: z.boolean() }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'properties', input.propertyId),
    access: 'write',
    async change(ctx, { propertyId, lenderPays }) {
      const withoutAmount = ctx.db
        .prepare(
          `DELETE FROM bills WHERE property_id = ? AND cluster_id = ? AND category = 'taxes'
             AND amount_cents IS NULL AND expense_id IS NULL`,
        )
        .bind(propertyId, ctx.clusterId);
      return {
        statements: lenderPays
          ? [saveSetting(ctx, propertyId, { lender_pays: 1 }), withoutAmount]
          : [saveSetting(ctx, propertyId, { lender_pays: 0, billed_year: null })],
        refused: notFound('property'),
        summary: lenderPays
          ? 'Leave the property tax to the lender'
          : 'Pay the property tax without the lender',
        targetId: propertyId,
        result: { id: propertyId },
      };
    },
  }),

  clusterChange({
    name: 'start_protest',
    description:
      "Start keeping track of a property tax protest for one rental and year. This files nothing: the owner sends the packet to the county themselves. Give the date and value on the county's notice when you have them.",
    input: z.strictObject({
      propertyId: id,
      taxYear: year.optional().describe('Leave out for the year whose deadline is next'),
      ...protestFields,
    }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'properties', input.propertyId),
    access: 'write',
    async change(ctx, { propertyId, taxYear = nextSeason(dayOf(ctx, undefined)).taxYear, ...fields }) {
      const property = await ctx.db
        .prepare('SELECT street FROM properties WHERE id = ? AND cluster_id = ?')
        .bind(propertyId, ctx.clusterId)
        .first<{ street: string }>();
      if (!property) throw notFound('property');
      const protestId = crypto.randomUUID();
      const now = ctx.now.toISOString();
      const row = insertValues({
        id: protestId,
        cluster_id: ctx.clusterId,
        property_id: propertyId,
        tax_year: taxYear,
        ...toColumns(fields),
        status: 'prepared',
        created_at: now,
        updated_at: now,
      });
      return {
        statements: [
          ctx.db
            .prepare(
              `INSERT INTO protests (${row.columns}) VALUES (${row.placeholders})
               ON CONFLICT (property_id, tax_year) DO NOTHING`,
            )
            .bind(...row.values),
        ],
        refused: new AppError(
          'conflict',
          `There is already a ${taxYear} protest for this property. Change that one.`,
        ),
        summary: `Start the ${taxYear} tax protest for ${property.street}`,
        targetId: protestId,
        result: { id: protestId, taxYear },
      };
    },
  }),

  clusterChange({
    name: 'update_protest',
    description:
      'Keep a protest up to date: when it was filed, the hearing, and how it ended. Send only the fields to change. dropped means the owner decided against it.',
    input: z.strictObject({ protestId: id, ...updateFields }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'protests', input.protestId),
    access: 'write',
    async change(ctx, { protestId, ...fields }) {
      const { set, values } = assignments(toColumns(fields));
      const before = await ctx.db
        .prepare(
          `SELECT t.tax_year AS taxYear, t.status, p.street FROM protests t JOIN properties p ON p.id = t.property_id
           WHERE t.id = ? AND t.cluster_id = ?`,
        )
        .bind(protestId, ctx.clusterId)
        .first<ProtestBefore>();
      if (!before) throw notFound('protest');
      const isMoving = fields.status !== undefined && fields.status !== before.status;
      return {
        statements: [
          ctx.db
            .prepare(`UPDATE protests SET ${set}, updated_at = ? WHERE id = ? AND cluster_id = ?`)
            .bind(...values, ctx.now.toISOString(), protestId, ctx.clusterId),
        ],
        refused: notFound('protest'),
        summary: `${isMoving ? `Mark as ${fields.status}` : 'Edit'} the ${before.taxYear} tax protest for ${before.street}`,
        targetId: protestId,
        before,
        result: { id: protestId },
      };
    },
  }),
];

async function findCountyHome(
  ctx: ClusterContext,
  record: { county: CountyId; account: string },
): Promise<CountyHome> {
  const asked = { ...record, account: record.account.toUpperCase() };
  const [[home] = []] = await findByAccount(countyData(ctx), [asked]);
  if (!home)
    throw new AppError('not_found', `${COUNTIES[record.county].name} County has no home with that account.`);
  return home;
}
