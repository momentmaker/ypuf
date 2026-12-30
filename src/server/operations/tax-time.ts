import { z } from 'zod';
import { type CategoryId, isDeductible } from '../../shared/categories.ts';
import {
  type AssetKind,
  type Building,
  buildingCents,
  type DepreciationYear,
  depreciate,
  type Improvement,
} from '../../shared/depreciation.ts';
import { FORM_YEAR } from '../../shared/irs.ts';
import { fromCents, toCents } from '../../shared/money.ts';
import type { PropertyKind } from '../../shared/records.ts';
import {
  type Advice,
  adviseOnWork,
  smallTaxpayerLimit,
  WORK_FACT_IDS,
  WORK_FACTS,
  type WorkOnBuilding,
} from '../../shared/repair-or-improvement.ts';
import { filingFor, type OwnerShare, personalUseWords, TYPE_CODES } from '../../shared/schedule-e.ts';
import type { ReceiptCover, TaxColumn, TaxWorksheet } from '../../shared/tax-time.ts';
import { checkYear, type YearEndCheck, type YearExpense } from '../../shared/year-end.ts';
import type { ClusterContext } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import { hashToken } from '../files.ts';
import { clusterChange, clusterRead } from '../operation.ts';
import { filesOf, type SummaryRow, summarizeProperty } from './expenses.ts';
import { id, line, price, year } from './fields.ts';
import { propertyLabel } from './properties.ts';
import { rentReceived } from './rent.ts';
import { clusterOf } from './sql.ts';

interface PropertyRow {
  id: string;
  street: string;
  city: string;
  nickname: string | null;
  kind: PropertyKind;
  purchasedOn: string | null;
  priceCents: number | null;
  landShareBasisPoints: number | null;
  inServiceOn: string | null;
  daysRented: number | null;
  daysPersonal: number | null;
}

interface YearRow extends Omit<YearExpense, 'hasReceipt' | 'noReceipt' | 'isPartOfPayment'> {
  nameId: string | null;
  fileCount: number;
  noReceipt: number;
  paymentId: string | null;
}

interface ImprovementRow {
  id: string;
  propertyId: string;
  label: string;
  cents: number;
  inServiceOn: string;
  asset: AssetKind;
}

interface TaxYear {
  year: number;
  properties: PropertyRow[];
  owners: Map<string, OwnerShare[]>;
  expenses: YearRow[];
  improvements: Map<string, Improvement[]>;
}

async function loadTaxYear(ctx: ClusterContext, inYear: number): Promise<TaxYear> {
  const [properties, owners, expenses, improvements] = await ctx.db.batch([
    ctx.db
      .prepare(
        `SELECT p.id, p.street, p.city, p.nickname, p.kind, p.purchased_on AS purchasedOn,
                p.purchase_price_cents AS priceCents, p.land_share_basis_points AS landShareBasisPoints,
                COALESCE(p.in_service_on, p.purchased_on) AS inServiceOn,
                t.days_rented AS daysRented, t.days_personal AS daysPersonal
         FROM properties p LEFT JOIN property_tax_years t ON t.property_id = p.id AND t.year = ?2
         WHERE p.cluster_id = ?1 ORDER BY p.created_at, p.rowid`,
      )
      .bind(ctx.clusterId, inYear),
    ctx.db
      .prepare(
        `SELECT po.property_id AS propertyId, o.name, o.kind, po.share_basis_points / 100.0 AS percent
         FROM property_owners po JOIN owners o ON o.id = po.owner_id
         WHERE po.cluster_id = ? ORDER BY po.share_basis_points DESC, o.name`,
      )
      .bind(ctx.clusterId),
    ctx.db
      .prepare(
        `SELECT e.id, e.property_id AS propertyId, e.spent_on AS spentOn, e.amount_cents AS cents, e.category,
                e.vendor, e.name_id AS nameId, n.name, e.description, e.no_receipt AS noReceipt,
                e.payment_id AS paymentId, (SELECT count(*) FROM files WHERE ${filesOf('e')}) AS fileCount
         FROM expenses e LEFT JOIN expense_names n ON n.id = e.name_id
         WHERE e.cluster_id = ? AND substr(e.spent_on, 1, 4) = ? ORDER BY e.spent_on, e.rowid`,
      )
      .bind(ctx.clusterId, String(inYear)),
    ctx.db
      .prepare(
        `SELECT e.id, e.property_id AS propertyId, COALESCE(n.name, e.description, e.vendor, 'An improvement') AS label,
                e.amount_cents AS cents, COALESCE(e.in_service_on, e.spent_on) AS inServiceOn,
                COALESCE(e.depreciates_as, 'building') AS asset
         FROM expenses e LEFT JOIN expense_names n ON n.id = e.name_id
         WHERE e.cluster_id = ?1 AND e.category = 'improvement' AND e.property_id IS NOT NULL
           AND substr(COALESCE(e.in_service_on, e.spent_on), 1, 4) <= ?2
         ORDER BY inServiceOn, e.rowid`,
      )
      .bind(ctx.clusterId, String(inYear)),
  ]);
  const groupByProperty = <Row extends { propertyId: string }>(rows: unknown[] | undefined) =>
    Map.groupBy((rows ?? []) as Row[], (row) => row.propertyId);
  return {
    year: inYear,
    properties: (properties?.results ?? []) as PropertyRow[],
    owners: groupByProperty<OwnerShare & { propertyId: string }>(owners?.results),
    expenses: (expenses?.results ?? []) as YearRow[],
    improvements: groupByProperty<ImprovementRow>(improvements?.results),
  };
}

const nameOf = ({ nickname, street }: PropertyRow) => nickname ?? street;

function depreciationOf(taxYear: TaxYear, property: PropertyRow): DepreciationYear {
  return depreciate(property satisfies Building, taxYear.improvements.get(property.id) ?? [], taxYear.year);
}

const sum = (rows: { cents: number }[]) => rows.reduce((total, { cents }) => total + cents, 0);

function receiptsOf(rows: YearRow[]): ReceiptCover {
  const covered = rows.filter(({ fileCount }) => fileCount > 0);
  return {
    covered: fromCents(sum(covered)),
    spent: fromCents(sum(rows)),
    without: rows.length - covered.length,
  };
}

function columnOf(taxYear: TaxYear, property: PropertyRow, rentCents: number | undefined): TaxColumn {
  const { id: propertyId, street, city, kind, daysRented, daysPersonal } = property;
  const rows = taxYear.expenses.filter((row) => row.propertyId === propertyId);
  const summaryRows = rows.map((row): SummaryRow => ({ ...row, street, city }));
  const { lines, improvementTotal, principalTotal } = summarizeProperty(summaryRows);
  const depreciation = depreciationOf(taxYear, property);
  const deductible = sum(rows.filter(({ category }) => isDeductible(category)));
  const totalExpenses = deductible + depreciation.cents;
  const owners = (taxYear.owners.get(propertyId) ?? []).map(({ name, kind: ownerKind, percent }) => ({
    name,
    kind: ownerKind,
    percent,
  }));
  return {
    propertyId,
    name: nameOf(property),
    address: propertyLabel(property),
    kind,
    typeCode: TYPE_CODES[kind].code,
    typeLabel: TYPE_CODES[kind].label,
    daysRented,
    daysPersonal,
    personalUse: personalUseWords(daysRented, daysPersonal),
    owners,
    filing: filingFor(owners),
    rent: rentCents === undefined ? null : fromCents(rentCents),
    lines: lines.filter(({ category }) => isDeductible(category)),
    others: summarizeProperty(summaryRows.filter(({ category }) => category === 'other')).names,
    depreciation: {
      total: fromCents(depreciation.cents),
      items: depreciation.items.map(({ costCents, cents, rate, ...item }) => ({
        ...item,
        cost: fromCents(costCents),
        percent: `${rate / 1000}%`,
        amount: fromCents(cents),
      })),
      missing: depreciation.missing,
      forPreparer: depreciation.unworked.map(({ costCents, ...item }) => ({
        ...item,
        cost: fromCents(costCents),
      })),
    },
    totalExpenses: fromCents(totalExpenses),
    net: rentCents === undefined ? null : fromCents(rentCents - totalExpenses),
    improvementTotal,
    principalTotal,
    receipts: receiptsOf(rows),
  };
}

/** What the building cost, with the improvements made to it before this year. */
function unadjustedCents(taxYear: TaxYear, property: PropertyRow): number | null {
  const cost = buildingCents(property);
  if (cost === null) return null;
  const earlier = (taxYear.improvements.get(property.id) ?? []).filter(
    ({ asset, inServiceOn }) => asset === 'building' && Number(inServiceOn.slice(0, 4)) < taxYear.year,
  );
  return cost + sum(earlier);
}

const WORK_ON_BUILDING: CategoryId[] = ['repairs', 'cleaning_maintenance', 'improvement'];

function workOnBuilding(taxYear: TaxYear, property: PropertyRow): WorkOnBuilding | null {
  const cost = unadjustedCents(taxYear, property);
  const limitCents = cost === null ? null : smallTaxpayerLimit(cost);
  if (limitCents === null) return null;
  const work = taxYear.expenses.filter(
    ({ propertyId, category }) => propertyId === property.id && WORK_ON_BUILDING.includes(category),
  );
  return { spentCents: sum(work), limitCents };
}

const forOneYear = z.strictObject({ clusterId: id, year });

const days = z.number().int().min(0).max(366).nullable().optional();

const daysIn = (inYear: number) =>
  (Date.UTC(inYear + 1, 0, 1) - Date.UTC(inYear, 0, 1)) / (24 * 60 * 60 * 1000);

export const taxTimeOperations = [
  clusterRead({
    name: 'get_tax_worksheet',
    description: `Lay out a year like Part I of Schedule E. One column per property: type, days, rent, each line, depreciation on line 18, total, and net. Also says which properties go on another form, such as a partnership's Form 8825, and what ypuf doesn't work out. Line numbers are from the ${FORM_YEAR} form. It is a worksheet for the owner and their tax preparer, not tax advice, and nothing is filed.`,
    input: forOneYear,
    role: 'viewer',
    findCluster: async (_db, input) => input.clusterId,
    async read(ctx, { year: inYear }): Promise<TaxWorksheet> {
      const [taxYear, rent] = await Promise.all([
        loadTaxYear(ctx, inYear),
        rentReceived(ctx, ctx.clusterId, inYear),
      ]);
      const shared = taxYear.expenses.filter(({ propertyId }) => propertyId === null);
      return {
        year: inYear,
        formYear: FORM_YEAR,
        columns: taxYear.properties
          .filter(({ purchasedOn }) => purchasedOn === null || Number(purchasedOn.slice(0, 4)) <= inYear)
          .toSorted((a, b) => nameOf(a).localeCompare(nameOf(b), 'en', { numeric: true }))
          .map((property) => columnOf(taxYear, property, rent.get(property.id))),
        receipts: receiptsOf(taxYear.expenses),
        shared: shared.length === 0 ? null : { count: shared.length, total: fromCents(sum(shared)) },
      };
    },
  }),

  clusterRead({
    name: 'get_tax_pack',
    description:
      'Get the link to download a year for a tax preparer. It is one ZIP with a page to open first, the worksheet, every expense, the rent received, and every receipt, filed by rental and line of Schedule E. The person must open it in a browser where they are signed in.',
    input: forOneYear,
    role: 'viewer',
    findCluster: async (_db, input) => input.clusterId,
    read: async (ctx, { year: inYear }) => ({
      downloadUrl: new URL(`/api/tax-pack/${ctx.clusterId}/${inYear}`, ctx.settings.appUrl).toString(),
    }),
  }),

  clusterRead({
    name: 'check_tax_year',
    description:
      'Look over a year before it goes to a tax preparer. It finds usual costs that are missing, repairs that may be improvements and the other way around, improvements without a receipt, costs with no property, and people who may need a 1099-NEC. These are things to check, not mistakes. Ask the person before changing anything.',
    input: forOneYear,
    role: 'viewer',
    findCluster: async (_db, input) => input.clusterId,
    async read(ctx, { year: inYear }): Promise<YearEndCheck[]> {
      const [taxYear, answers] = await Promise.all([
        loadTaxYear(ctx, inYear),
        ctx.db
          .prepare('SELECT question FROM tax_answers WHERE cluster_id = ? AND year = ?')
          .bind(ctx.clusterId, inYear)
          .all<{ question: string }>(),
      ]);
      const records = {
        year: inYear,
        today: ctx.now.toISOString().slice(0, 10),
        properties: taxYear.properties.map((property) => ({
          id: property.id,
          name: nameOf(property),
          kind: property.kind,
          purchasedOn: property.purchasedOn,
          missing: depreciationOf(taxYear, property).missing,
          buildingCents: unadjustedCents(taxYear, property),
        })),
        expenses: taxYear.expenses.map(({ fileCount, noReceipt, paymentId, ...expense }) => ({
          ...expense,
          hasReceipt: fileCount > 0,
          noReceipt: noReceipt === 1,
          isPartOfPayment: paymentId !== null,
        })),
      };
      const answered = new Set(answers.results.map(({ question }) => question));
      return Promise.all(
        checkYear(records).map(async ({ isAbout, ...check }) => {
          // What a question is about can be long, such as the description of an expense.
          const questionId = await hashToken(isAbout);
          return { id: questionId, isAnswered: answered.has(questionId), ...check };
        }),
      );
    },
  }),

  clusterChange({
    name: 'answer_tax_question',
    description: 'Say that something from check_tax_year is fine the way it is, or take that back.',
    input: forOneYear.extend({ questionId: line(100), isFine: z.boolean() }),
    role: 'manager',
    findCluster: async (_db, input) => input.clusterId,
    access: 'person',
    async change({ db, clusterId, now }, { year: inYear, questionId, isFine }) {
      return {
        statements: [
          isFine
            ? db
                .prepare(
                  `INSERT INTO tax_answers (cluster_id, year, question, answered_at) VALUES (?, ?, ?, ?)
                   ON CONFLICT DO UPDATE SET answered_at = excluded.answered_at`,
                )
                .bind(clusterId, inYear, questionId, now.toISOString())
            : db
                .prepare('DELETE FROM tax_answers WHERE cluster_id = ? AND year = ? AND question = ?')
                .bind(clusterId, inYear, questionId),
        ],
        refused: notFound('question'),
        summary: null,
        targetId: clusterId,
        result: { isFine },
      };
    },
  }),

  clusterRead({
    name: 'advise_on_work',
    description:
      'Work out whether a bigger cost sounds like a repair or an improvement. A repair is deducted this year, and an improvement is depreciated over years. It also says which choices could let the owner deduct it now. Ask the person which of the facts are true. It explains the IRS rules and links to them. The owner decides.',
    input: z.strictObject({
      clusterId: id,
      propertyId: id.optional().describe('Lets it check the limit for small landlords on that building'),
      year,
      amount: price,
      facts: z
        .array(z.enum(WORK_FACT_IDS))
        .describe(WORK_FACT_IDS.map((fact) => `${fact}: ${WORK_FACTS[fact]}`).join('. ')),
    }),
    role: 'viewer',
    findCluster: async (_db, input) => input.clusterId,
    async read(
      ctx,
      { propertyId, year: inYear, amount, facts },
    ): Promise<Advice & { building: WorkOnBuilding | null }> {
      let building: WorkOnBuilding | null = null;
      if (propertyId !== undefined) {
        const taxYear = await loadTaxYear(ctx, inYear);
        const property = taxYear.properties.find((one) => one.id === propertyId);
        if (!property) throw notFound('property');
        building = workOnBuilding(taxYear, property);
      }
      return { ...adviseOnWork(facts, toCents(amount), building), building };
    },
  }),

  clusterChange({
    name: 'set_tax_days',
    description:
      'Record how many days of a year a property was rented, and how many the owner used it. It’s for line 2 of Schedule E. Only days at a fair price count as rented, and days of the owner’s family count as the owner’s. Send only what to change. Null clears it.',
    input: z.strictObject({ propertyId: id, year, daysRented: days, daysPersonal: days }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'properties', input.propertyId),
    access: 'write',
    async change(ctx, { propertyId, year: inYear, daysRented, daysPersonal }) {
      if (daysRented === undefined && daysPersonal === undefined) {
        throw new AppError('invalid_input', 'Say how many days.');
      }
      const before = await ctx.db
        .prepare(
          `SELECT p.street, p.city, t.days_rented AS daysRented, t.days_personal AS daysPersonal
           FROM properties p LEFT JOIN property_tax_years t ON t.property_id = p.id AND t.year = ?
           WHERE p.id = ? AND p.cluster_id = ?`,
        )
        .bind(inYear, propertyId, ctx.clusterId)
        .first<Pick<PropertyRow, 'street' | 'city' | 'daysRented' | 'daysPersonal'>>();
      if (!before) throw notFound('property');
      const rented = daysRented === undefined ? before.daysRented : daysRented;
      const personal = daysPersonal === undefined ? before.daysPersonal : daysPersonal;
      if ((rented ?? 0) + (personal ?? 0) > daysIn(inYear)) {
        throw new AppError('invalid_input', `${inYear} only had ${daysIn(inYear)} days.`);
      }
      return {
        statements: [
          ctx.db
            .prepare(
              `INSERT INTO property_tax_years (property_id, cluster_id, year, days_rented, days_personal)
               VALUES (?, ?, ?, ?, ?)
               ON CONFLICT (property_id, year) DO UPDATE SET
                 days_rented = excluded.days_rented, days_personal = excluded.days_personal`,
            )
            .bind(propertyId, ctx.clusterId, inYear, rented, personal),
        ],
        refused: notFound('property'),
        summary: `Set the days ${propertyLabel(before)} was rented in ${inYear}`,
        targetId: propertyId,
        before: { year: inYear, daysRented: before.daysRented, daysPersonal: before.daysPersonal },
        result: { id: propertyId },
      };
    },
  }),
];
