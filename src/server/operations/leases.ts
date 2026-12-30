import { z } from 'zod';
import { unitWords } from '../../shared/buildings.ts';
import { daysAfter } from '../../shared/dates.ts';
import { dayOf } from '../../shared/format.ts';
import type { PageNeed, ReadyReminder } from '../../shared/home.ts';
import { REMINDER_SUBJECT, rentReminder } from '../../shared/letters.ts';
import { fromCents, toCents } from '../../shared/money.ts';
import { type MoveInFacts, type MoveInTicks, moveInSteps } from '../../shared/move-in.ts';
import type {
  ConditionNote,
  FileRecord,
  Lease,
  LeaseDetail,
  Message,
  Moment,
  RentEntry,
  Tenant,
} from '../../shared/records.ts';
import {
  firstPart,
  type LedgerEntry,
  movedCountFrom,
  nextRentDay,
  partsOf,
  type RentEntryKind,
  type RentTerms,
  rentLines,
  type Standing,
  type Stay,
  standingOf,
  usualParts,
} from '../../shared/rent.ts';
import { type LeaseBooks, lastRents } from '../../shared/rent-history.ts';
import { HOME_TIME_ZONE } from '../../shared/report.ts';
import {
  type Deadline,
  deadlinesOf,
  lateFeeAllowedFrom,
  reasonableLateFeeCents,
  STATE_RULES,
} from '../../shared/state-rules.ts';
import type { AccountContext, ClusterContext } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import { clusterChange, clusterRead } from '../operation.ts';
import { date, id, line, paragraph, positivePrice, price } from './fields.ts';
import { MINE, type NeedSource } from './needs.ts';
import { isNoticeOver, type NoticeRow, presentNotice, SELECT_NOTICE, WAS_RENEWED } from './notice-rows.ts';
import {
  alongWith,
  assignments,
  clusterOf,
  countOf,
  insertValues,
  type Row,
  withoutUndefined,
} from './sql.ts';
import { requireUnit } from './units.ts';

const USUAL_GRACE_DAYS = 3;
/** A lease someone left stays on the list this long, because the deposit and the last rent take a while. */
const DAYS_SHOWN_AFTER_LEAVING = 120;

const tenant = z.strictObject({
  name: line(120),
  email: z.email().max(254).nullable().default(null),
  phone: line(40).nullable().default(null),
});

const requiredFields = {
  tenants: z.array(tenant).min(1).max(12).describe('Everyone on the lease'),
  startsOn: date,
  rent: positivePrice.describe('Rent for one month, in dollars as text'),
};

const optionalFields = {
  endsOn: date.nullable().optional().describe('Leave out when it goes from month to month'),
  dueDay: z.number().int().min(1).max(28).optional().describe('Day of the month rent is due. 1 if left out'),
  graceDays: z
    .number()
    .int()
    .min(0)
    .max(28)
    .optional()
    .describe('Days after the due day before ypuf calls it late. 3 if left out'),
  countFrom: date
    .optional()
    .describe(
      'The first rent ypuf should expect. Leave out to start with this month, or with the lease if it starts later. Everything before it counts as settled',
    ),
  firstRent: price
    .optional()
    .describe(
      'What new tenants pay for the month they move in, when that isn’t a whole one. It is due on the first day. Leave out for their share of the rent by days',
    ),
  deposit: price.optional().describe('Security deposit held, in dollars as text'),
  notes: paragraph.nullable().optional(),
};

const today = date.optional().describe("The person's own date. Leave out to use UTC.");

type LeaseFields = Partial<z.output<z.ZodObject<typeof requiredFields & typeof optionalFields>>> & {
  rekeyedOn?: string | null | undefined;
  unitId?: string | null | undefined;
};

export interface LeaseRow {
  id: string;
  clusterId: string;
  propertyId: string;
  street: string;
  city: string;
  nickname: string | null;
  state: string;
  unitId: string | null;
  unit: string | null;
  unitCount: number;
  tenantsJson: string;
  startsOn: string;
  endsOn: string | null;
  rentCents: number;
  dueDay: number;
  countFrom: string;
  graceDays: number;
  /** What they pay for the month they moved in, and for the one they leave. Null for a whole one. */
  firstRentCents: number | null;
  lastRentCents: number | null;
  depositCents: number;
  renewsId: string | null;
  renewedById: string | null;
  renewedOn: string | null;
  leftOn: string | null;
  rekeyedOn: string | null;
  movedOutOn: string | null;
  forwardingAddress: string | null;
  depositSettledOn: string | null;
  deductionsJson: string;
  moveInJson: string;
  yearBuilt: number | null;
  notes: string | null;
  /** The day they left, noted on the lease that renews this one, which may not have started by then. */
  renewalLeftOn: string | null;
  noticesJson: string;
  /** The books of all leases with these tenants. Null without any notice, which is what needs them. */
  tenancyJson: string | null;
  createdAt: string;
  updatedAt: string;
  entriesJson: string;
}

/** Names a table `tenancy` with a lease, what it renews, and what renews it. Ends by itself, because UNION skips repeats. */
export const TENANCY_OF = (leaseId: string): string => `tenancy (id) AS (
  SELECT ${leaseId}
  UNION
  SELECT other.id FROM tenancy JOIN leases this ON this.id = tenancy.id
  JOIN leases other ON other.id = this.renews_id OR other.renews_id = this.id)`;

/** With every payment and charge, because what a tenant owes follows from all of them. */
export const SELECT_LEASE = `
  SELECT l.id, l.cluster_id AS clusterId, l.property_id AS propertyId, p.street, p.city, p.nickname, p.state,
         l.unit_id AS unitId, u.name AS unit, (SELECT count(*) FROM units WHERE property_id = p.id) AS unitCount,
         l.tenants_json AS tenantsJson, l.starts_on AS startsOn, l.ends_on AS endsOn, l.rent_cents AS rentCents,
         l.due_day AS dueDay, l.count_from AS countFrom, l.grace_days AS graceDays,
         l.first_rent_cents AS firstRentCents, l.last_rent_cents AS lastRentCents, l.deposit_cents AS depositCents,
         l.renews_id AS renewsId, (SELECT id FROM leases WHERE renews_id = l.id) AS renewedById,
         (SELECT starts_on FROM leases WHERE renews_id = l.id) AS renewedOn,
         (WITH RECURSIVE line (id, left_on) AS (
            SELECT l.id, l.moved_out_on
            UNION SELECT later.id, later.moved_out_on FROM leases later JOIN line ON later.renews_id = line.id)
          SELECT max(left_on) FROM line) AS leftOn,
         (SELECT moved_out_on FROM leases WHERE renews_id = l.id) AS renewalLeftOn,
         l.rekeyed_on AS rekeyedOn, l.moved_out_on AS movedOutOn, l.forwarding_address AS forwardingAddress,
         l.deposit_settled_on AS depositSettledOn, l.deductions_json AS deductionsJson,
         l.move_in_json AS moveInJson, p.year_built AS yearBuilt, l.notes,
         (SELECT json_group_array(json_object('kind', kind, 'givenOn', given_on, 'leaveBy', leave_by, 'wasRenewed', wasRenewed))
          FROM (SELECT n.*, ${WAS_RENEWED} AS wasRenewed FROM notices n WHERE n.lease_id = l.id
                ORDER BY n.given_on DESC, n.rowid DESC)) AS noticesJson,
         CASE WHEN EXISTS (SELECT 1 FROM notices WHERE lease_id = l.id) THEN (
           WITH RECURSIVE ${TENANCY_OF('l.id')}
           SELECT json_group_array(json_object(
             'rentCents', one.rent_cents, 'dueDay', one.due_day, 'countFrom', one.count_from, 'graceDays', one.grace_days,
             'firstRentCents', one.first_rent_cents, 'lastRentCents', one.last_rent_cents, 'renewsId', one.renews_id,
             'startsOn', one.starts_on, 'endsOn', one.ends_on, 'movedOutOn', one.moved_out_on,
             'renewedById', (SELECT id FROM leases WHERE renews_id = one.id),
             'renewalLeftOn', (SELECT moved_out_on FROM leases WHERE renews_id = one.id),
             'entries', (SELECT json_group_array(json_object('kind', kind, 'on', happened_on, 'cents', amount_cents))
                         FROM rent_entries WHERE lease_id = one.id)))
           FROM tenancy JOIN leases one ON one.id = tenancy.id) END AS tenancyJson,
         l.created_at AS createdAt, l.updated_at AS updatedAt,
         (SELECT json_group_array(json_object('kind', kind, 'on', happened_on, 'cents', amount_cents))
          FROM rent_entries WHERE lease_id = l.id) AS entriesJson
  FROM leases l JOIN properties p ON p.id = l.property_id LEFT JOIN units u ON u.id = l.unit_id`;

/** Every lease with these tenants, oldest first. A judge wants to see the whole time that they lived there. */
export async function tenancyOf(ctx: ClusterContext, leaseId: string): Promise<LeaseRow[]> {
  const { results } = await ctx.db
    .prepare(
      `WITH RECURSIVE ${TENANCY_OF('?1')}
       SELECT lease.* FROM tenancy JOIN (${SELECT_LEASE} WHERE l.cluster_id = ?2) lease ON lease.id = tenancy.id
       ORDER BY lease.startsOn`,
    )
    .bind(leaseId, ctx.clusterId)
    .all<LeaseRow>();
  return results;
}

export type MessageRow = Omit<Message, 'to' | 'phones' | 'isText'> & {
  toJson: string;
  phonesJson: string;
  isText: number;
};

export const SELECT_MESSAGE = `
  SELECT id, cluster_id AS clusterId, lease_id AS leaseId, subject, body, to_json AS toJson, phones_json AS phonesJson, agent_name AS agent,
         created_at AS createdAt, sent_at AS sentAt, sent_by AS sentBy, is_text AS isText
  FROM messages`;

export const presentMessage = ({ toJson, phonesJson, isText, ...row }: MessageRow): Message => ({
  ...row,
  to: JSON.parse(toJson),
  phones: JSON.parse(phonesJson),
  isText: isText === 1,
});

/** True for a message that an agent asked to send, until a person answers. Bind the current time last. */
export const IS_WAITING_FOR_YES = `EXISTS (
  SELECT 1 FROM approvals a WHERE a.cluster_id = messages.cluster_id AND a.operation IN ('send_message', 'text_message')
    AND a.status = 'pending' AND a.expires_at > ? AND a.input_json ->> 'messageId' = messages.id)`;

/** Who signs the messages of the person asking. */
export async function senderOf({ db, actor }: AccountContext): Promise<string> {
  const sender = await db
    .prepare(`SELECT COALESCE(NULLIF(name, ''), email) AS sender FROM "user" WHERE id = ?`)
    .bind(actor.userId)
    .first<string>('sender');
  if (sender === null) throw notFound('account');
  return sender;
}

export const addressesOf = (tenants: Tenant[]): string[] => [
  ...new Set(tenants.flatMap(({ email }) => email ?? [])),
];

export const phonesOf = (tenants: Tenant[]): Message['phones'] =>
  tenants.flatMap(({ name, phone }) => (phone ? [{ name, phone }] : []));

/** Who a text to these tenants won't reach. */
export const withoutPhone = (tenants: Tenant[]): string[] =>
  tenants.flatMap(({ name, phone }) => (phone ? [] : [name]));

export const tenantsOf = (row: { tenantsJson: string }): Tenant[] => JSON.parse(row.tenantsJson);

export function tenantNames(tenants: Tenant[]): string {
  const names = tenants.map(({ name }) => name);
  return names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')}, and ${names.at(-1)}`;
}

/** Such as "Creek house, Unit B". */
export function placeOf({ street, nickname, unit }: Pick<LeaseRow, 'street' | 'nickname' | 'unit'>): string {
  const name = nickname ?? street;
  return unit === null ? name : `${name}, ${unitWords(unit)}`;
}

type TermsRow = Pick<
  LeaseRow,
  | 'rentCents'
  | 'dueDay'
  | 'countFrom'
  | 'graceDays'
  | 'firstRentCents'
  | 'lastRentCents'
  | 'startsOn'
  | 'endsOn'
  | 'movedOutOn'
  | 'renewsId'
  | 'renewedById'
  | 'renewalLeftOn'
>;

function lastDayOf({ movedOutOn, renewedById, renewalLeftOn, endsOn }: TermsRow): string | null {
  if (movedOutOn !== null || renewedById === null) return movedOutOn;
  const ends = [endsOn, renewalLeftOn].filter((day) => day !== null);
  return ends.toSorted()[0] ?? null;
}

const stayOf = ({
  startsOn,
  endsOn,
  movedOutOn,
  renewsId,
}: Pick<LeaseRow, 'startsOn' | 'endsOn' | 'movedOutOn' | 'renewsId'>): Stay => ({
  startsOn,
  endsOn,
  movedOutOn,
  isRenewal: renewsId !== null,
});

export function termsOf(row: TermsRow): RentTerms {
  const { rentCents, dueDay, countFrom, graceDays, firstRentCents, lastRentCents } = row;
  const parts = partsOf({
    ...stayOf(row),
    dueDay,
    firstCents: firstRentCents,
    lastCents: lastRentCents,
  });
  return { rentCents, dueDay, countFrom, graceDays, lastDay: lastDayOf(row), parts };
}

export const standing = (row: LeaseRow, day: string): Standing =>
  standingOf(termsOf(row), JSON.parse(row.entriesJson) as LedgerEntry[], day);

const booksOf = (row: LeaseRow): LeaseBooks => ({
  terms: termsOf(row),
  entries: (JSON.parse(row.entriesJson) as LedgerEntry[]).map((entry) => ({ ...entry, note: null })),
});

/** The books of all leases with these tenants. Only there for a lease with a notice. */
const tenancyBooks = ({ tenancyJson }: LeaseRow): LeaseBooks[] =>
  (JSON.parse(tenancyJson ?? '[]') as (TermsRow & { entries: LedgerEntry[] })[]).map(
    ({ entries, ...terms }) => ({
      terms: termsOf(terms),
      entries: entries.map((entry) => ({ ...entry, note: null })),
    }),
  );

/** The newest one that still counts and says when their time is over. None once they left. */
function noticeOf(row: LeaseRow, day: string): { leaveBy: string } | null {
  if (row.renewalLeftOn !== null) return null;
  const notices = JSON.parse(row.noticesJson) as Pick<
    NoticeRow,
    'kind' | 'givenOn' | 'leaveBy' | 'wasRenewed'
  >[];
  const books = tenancyBooks(row);
  const { leaveBy = null } =
    notices.find((notice) => notice.leaveBy !== null && !isNoticeOver(notice, books, day)) ?? {};
  return leaveBy === null ? null : { leaveBy };
}

function deadlinesFor(row: LeaseRow, day: string): Deadline[] {
  return deadlinesOf(
    {
      state: row.state,
      startsOn: row.startsOn,
      endsOn: row.endsOn,
      isRenewal: row.renewsId !== null,
      isRenewed: row.renewedById !== null,
      rekeyedOn: row.rekeyedOn,
      movedOutOn: row.movedOutOn,
      depositCents: row.depositCents,
      depositSettledOn: row.depositSettledOn,
      enteredOn: row.createdAt.slice(0, 10),
      notice: noticeOf(row, day),
    },
    day,
  );
}

type SignedRow = Omit<MoveInFacts['papers'][number], 'isSigned' | 'hasBooklet'> & {
  isSigned: number;
  hasBooklet: number;
};

/** The first rent is there when it's paid in full, also before it comes due. */
function isFirstRentPaid(row: LeaseRow, day: string): boolean {
  const { owed, balanceCents } = standing(row, day);
  const first = owed.find(({ kind }) => kind === 'rent');
  if (first) return first.paidCents >= first.cents;
  const [next] = rentLines(termsOf(row), daysAfter(row.countFrom, 62));
  return next !== undefined && -balanceCents >= next.cents;
}

/** A paper from longer before the day they left is about another time, when they stayed after all. */
const DAYS_BEFORE_LEAVING = 30;

/** What the tenants wrote about where their deposit goes. Nothing while they live there. */
export const addressStatement = (
  db: D1Database,
  { id: leaseId, movedOutOn }: LeaseRow,
): D1PreparedStatement =>
  db
    .prepare(
      `SELECT signer.position, signer.new_address AS address
       FROM signers signer JOIN signings s ON s.id = signer.signing_id
       WHERE s.lease_id = ?1 AND s.paper = 'walk_out' AND signer.new_address IS NOT NULL
         AND s.created_at >= date(?2, '-${DAYS_BEFORE_LEAVING} days')
       ORDER BY signer.signed_at`,
    )
    .bind(leaseId, movedOutOn);

/** The last answer of each tenant, by their place on the lease, because the owner can correct a name. */
export function newAddressesOf(row: LeaseRow, found: unknown[] | undefined): LeaseDetail['newAddresses'] {
  const said = (found ?? []) as { position: number; address: string }[];
  return tenantsOf(row).flatMap(({ name }, place) => {
    const last = said.findLast(({ position }) => position === place);
    return last ? [{ name, address: last.address }] : [];
  });
}

function keysOf({ moveInJson }: LeaseRow): LeaseDetail['keys'] {
  const { keys } = JSON.parse(moveInJson) as MoveInTicks;
  return keys ? { on: keys.on, note: keys.note ?? null } : null;
}

const moveInOf = (row: LeaseRow, papers: SignedRow[], day: string) =>
  moveInSteps(
    {
      state: row.state,
      startsOn: row.startsOn,
      enteredOn: row.createdAt.slice(0, 10),
      isRenewal: row.renewsId !== null,
      isRenewed: row.renewedById !== null,
      movedOutOn: row.movedOutOn,
      yearBuilt: row.yearBuilt,
      depositCents: row.depositCents,
      isRentPaid: isFirstRentPaid(row, day),
      rekeyedOn: row.rekeyedOn,
      ticks: JSON.parse(row.moveInJson),
      papers: papers.map(({ isSigned, signedOn, sentOn, hasBooklet, ...paper }) => ({
        ...paper,
        sentOn: dayOf(sentOn, HOME_TIME_ZONE),
        hasBooklet: hasBooklet === 1,
        isSigned: isSigned === 1,
        signedOn: signedOn && dayOf(signedOn, HOME_TIME_ZONE),
      })),
    },
    day,
  );

function present(row: LeaseRow, day: string): Lease {
  const { owed, balanceCents, openSince, isLate } = standing(row, day);
  const dueThisMonth = owed.filter(({ kind, on }) => kind === 'rent' && on.slice(0, 7) === day.slice(0, 7));
  const add = (part: 'cents' | 'paidCents') =>
    fromCents(dueThisMonth.reduce((sum, line) => sum + line[part], 0));
  const {
    street: _street,
    city: _city,
    nickname: _nickname,
    unitCount: _unitCount,
    tenantsJson: _tenants,
    rentCents,
    firstRentCents,
    lastRentCents,
    depositCents,
    deductionsJson,
    moveInJson: _moveIn,
    yearBuilt: _yearBuilt,
    renewalLeftOn: _renewalLeftOn,
    noticesJson: _notices,
    tenancyJson: _tenancy,
    entriesJson: _entries,
    ...rest
  } = row;
  return {
    ...rest,
    place: placeOf(row),
    tenants: tenantsOf(row),
    rent: fromCents(rentCents),
    firstRent: firstRentCents === null ? null : fromCents(firstRentCents),
    lastRent: lastRentCents === null ? null : fromCents(lastRentCents),
    deposit: fromCents(depositCents),
    deductions: (JSON.parse(deductionsJson) as { what: string; cents: number }[]).map(({ what, cents }) => ({
      what,
      amount: fromCents(cents),
    })),
    balance: fromCents(balanceCents),
    openSince,
    isLate,
    nextRentOn: nextRentDay(termsOf(row), day),
    thisMonth: { due: add('cents'), paid: add('paidCents') },
    lastRents: lastRents(booksOf(row), day),
    deadlines: deadlinesFor(row, day),
  };
}

export function leaseClusterOf(db: D1Database, leaseId: string): Promise<string | null> {
  return clusterOf(db, 'leases', leaseId);
}

export async function findLease(ctx: ClusterContext, leaseId: string): Promise<LeaseRow> {
  const row = await ctx.db
    .prepare(`${SELECT_LEASE} WHERE l.id = ? AND l.cluster_id = ?`)
    .bind(leaseId, ctx.clusterId)
    .first<LeaseRow>();
  if (!row) throw notFound('lease');
  return row;
}

/** Also finds it by a payment on the lease. Null when neither is there anymore. */
export function propertyOfLease(
  ctx: ClusterContext,
  { leaseId, entryId }: { leaseId?: string | undefined; entryId?: string | undefined },
): Promise<string | null> {
  return ctx.db
    .prepare(
      `SELECT property_id FROM leases
       WHERE cluster_id = ?1 AND id = COALESCE(?2, (SELECT lease_id FROM rent_entries WHERE id = ?3))`,
    )
    .bind(ctx.clusterId, leaseId ?? null, entryId ?? null)
    .first<string>('property_id');
}

export const dayFor = (ctx: ClusterContext, day: string | undefined): string =>
  day ?? ctx.now.toISOString().slice(0, 10);

function toColumns(fields: LeaseFields): Row {
  return withoutUndefined({
    tenants_json: fields.tenants && JSON.stringify(fields.tenants),
    unit_id: fields.unitId,
    starts_on: fields.startsOn,
    ends_on: fields.endsOn,
    rent_cents: fields.rent === undefined ? undefined : toCents(fields.rent),
    due_day: fields.dueDay,
    count_from: fields.countFrom,
    grace_days: fields.graceDays,
    first_rent_cents: fields.firstRent === undefined ? undefined : toCents(fields.firstRent),
    deposit_cents: fields.deposit === undefined ? undefined : toCents(fields.deposit),
    rekeyed_on: fields.rekeyedOn,
    notes: fields.notes,
  });
}

function requireOrder(startsOn: string, endsOn: string | null | undefined): void {
  if (endsOn && endsOn < startsOn) throw new AppError('invalid_input', 'The lease ends before it starts.');
}

/** Rent counts from this month, or from the start of a lease that starts later. */
function usualCountFrom(startsOn: string, day: string): string {
  const thisMonth = `${day.slice(0, 7)}-01`;
  return startsOn > thisMonth ? startsOn : thisMonth;
}

const newStay = ({ startsOn, endsOn = null }: Pick<Stay, 'startsOn'> & LeaseFields): Stay => ({
  startsOn,
  endsOn,
  movedOutOn: null,
  isRenewal: false,
});

/** The books and a part of a month follow a corrected day or rent, unless the owner said how much the part is. */
function recounted(before: LeaseRow, fields: LeaseFields, day: string): Row {
  const old = stayOf(before);
  const { startsOn = old.startsOn, endsOn = old.endsOn, rent, dueDay = before.dueDay } = fields;
  const stay = { ...old, startsOn, endsOn };
  const was = usualParts(old, before);
  const is = usualParts(stay, { rentCents: rent === undefined ? before.rentCents : toCents(rent), dueDay });
  const isWholeNow = firstPart(stay) === null;
  return withoutUndefined({
    count_from: startsOn === old.startsOn ? undefined : movedCountFrom(before, startsOn, day),
    first_rent_cents: before.firstRentCents === was.first || isWholeNow ? is.first : undefined,
    last_rent_cents: before.lastRentCents === was.last ? is.last : undefined,
  });
}

/** Messages that aren't sent yet go to the new addresses, except one that a person is being asked about. */
function readdress(ctx: ClusterContext, leaseId: string, tenants: Tenant[]): D1PreparedStatement {
  return ctx.db
    .prepare(
      `UPDATE messages SET to_json = ?, phones_json = ? WHERE lease_id = ? AND sent_at IS NULL AND NOT ${IS_WAITING_FOR_YES}`,
    )
    .bind(
      JSON.stringify(addressesOf(tenants)),
      JSON.stringify(phonesOf(tenants)),
      leaseId,
      ctx.now.toISOString(),
    );
}

const deadlineTitles: Record<Deadline['kind'], (row: LeaseRow) => string> = {
  deposit: () => 'Return the deposit',
  rekey: () => 'Change the locks',
  lease_end: (row) => `${tenantNames(tenantsOf(row))}: lease ends`,
  notice: (row) => `${tenantNames(tenantsOf(row))}: the notice runs out`,
};

function readyReminder(
  row: LeaseRow & { sender: string; remindedAt: string | null },
  { today, ...open }: { balance: string; openSince: string | null; today: string },
): ReadyReminder {
  const tenants = tenantsOf(row);
  const lease = { tenants, place: placeOf(row), ...open };
  const { body } = rentReminder({ lease, sender: row.sender, today });
  return { phones: phonesOf(tenants), body, lastSentAt: row.remindedAt };
}

/** Late rent, and what the law or the lease wants done by a day. */
export const leaseNeeds: NeedSource = {
  statement: (ctx, day) =>
    ctx.db
      .prepare(
        `SELECT lease.*,
           (SELECT COALESCE(NULLIF(name, ''), email) FROM "user" WHERE id = ?1) AS sender,
           (SELECT max(sent_at) FROM messages m
            WHERE m.lease_id = lease.id AND m.subject LIKE '${REMINDER_SUBJECT}%') AS remindedAt
         FROM (${SELECT_LEASE}
           WHERE l.cluster_id IN (${MINE}) AND (l.moved_out_on IS NULL OR l.moved_out_on >= ?2
             OR (l.deposit_cents > 0 AND l.deposit_settled_on IS NULL))) lease`,
      )
      .bind(ctx.actor.userId, daysAfter(day, -DAYS_SHOWN_AFTER_LEAVING)),
  read: (rows, day) =>
    (rows as (LeaseRow & { sender: string; remindedAt: string | null })[]).flatMap((row) => {
      const at = row.unit === null ? '' : `${unitWords(row.unit)}: `;
      const need = (
        kind: PageNeed['kind'],
        what: string,
        rest: Pick<PageNeed, 'title' | 'amount' | 'due' | 'reminder' | 'about'>,
      ) => ({
        kind,
        id: `${row.id} ${what}`,
        recordId: row.id,
        propertyId: row.propertyId,
        since: null,
        who: tenantsOf(row).map(({ name }) => name.split(' ')[0] ?? name),
        unit: row.unit,
        ...rest,
        title: at + rest.title,
      });
      const { isLate, balanceCents, openSince } = standing(row, day);
      const late = isLate
        ? [
            need('rent', 'rent', {
              title: `Rent from ${tenantNames(tenantsOf(row))}`,
              amount: fromCents(balanceCents),
              due: openSince,
              reminder: readyReminder(row, { balance: fromCents(balanceCents), openSince, today: day }),
            }),
          ]
        : [];
      const deadlines = deadlinesFor(row, day).map(({ kind, due }) =>
        need('deadline', kind, {
          about: kind,
          title: deadlineTitles[kind](row),
          amount: kind === 'deposit' ? fromCents(row.depositCents) : null,
          due,
        }),
      );
      return [...late, ...deadlines];
    }),
};

interface EntryRow {
  id: string;
  kind: RentEntryKind;
  on: string;
  cents: number;
  note: string | null;
}

type ConditionPhoto = FileRecord & { moment: Moment; room: string };

export const leaseOperations = [
  clusterRead({
    name: 'list_leases',
    description:
      'List leases with who lives there, the rent, what they owe today, how the last rents came in, and what is due by when. Leaves out tenants who left and leases that a renewal took over, once they are settled, unless includePast is true. A renewal is there before it starts, too. forwardingAddress is only what the owner typed. get_lease also has what the tenants wrote.',
    input: z.strictObject({
      clusterId: id,
      propertyId: id.optional(),
      includePast: z.boolean().default(false),
      today,
    }),
    role: 'viewer',
    findCluster: async (_db, input) => input.clusterId,
    async read(ctx, input): Promise<Lease[]> {
      const { results } = await ctx.db
        .prepare(
          `${SELECT_LEASE} WHERE l.cluster_id = ?1 AND (?2 IS NULL OR l.property_id = ?2)
           ORDER BY p.created_at, p.rowid, u.position, l.starts_on DESC`,
        )
        .bind(ctx.clusterId, input.propertyId ?? null)
        .all<LeaseRow>();
      const day = dayFor(ctx, input.today);
      const leases = results.map((row) => present(row, day));
      const isOver = (on: string | null) => on !== null && on <= day;
      // Until then, somebody lives there under this one.
      const isDone = (lease: Lease) =>
        (isOver(lease.renewedOn) || isOver(lease.leftOn)) &&
        toCents(lease.balance) <= 0 &&
        lease.deadlines.length === 0;
      return input.includePast ? leases : leases.filter((lease) => !isDone(lease));
    },
  }),

  clusterRead({
    name: 'get_lease',
    description:
      'See one lease in full. It has the rent ledger, payments, messages to the tenants, notices they got, move-in and move-out notes and photos, deadlines, and what the law allows for a late fee. For new tenants, moveIn has what is left to do before they move in. For tenants who left, newAddresses has where each of them wrote that the deposit should go, and forwardingAddress has what the owner typed.',
    input: z.strictObject({ leaseId: id, today }),
    role: 'viewer',
    findCluster: (db, input) => leaseClusterOf(db, input.leaseId),
    async read(ctx, input): Promise<LeaseDetail> {
      const row = await findLease(ctx, input.leaseId);
      const day = dayFor(ctx, input.today);
      const [entries, messages, notes, photos, papers, notices, addresses] = await ctx.db.batch([
        ctx.db
          .prepare(
            `SELECT id, kind, happened_on AS "on", amount_cents AS cents, note FROM rent_entries
             WHERE lease_id = ? ORDER BY happened_on DESC, rowid DESC`,
          )
          .bind(row.id),
        ctx.db
          .prepare(`${SELECT_MESSAGE} WHERE lease_id = ? ORDER BY created_at DESC, rowid DESC`)
          .bind(row.id),
        ctx.db
          .prepare(
            `WITH RECURSIVE ${TENANCY_OF('?1')}
             SELECT lease_id AS leaseId, moment, room, note FROM condition_notes
             WHERE lease_id IN (SELECT id FROM tenancy) ORDER BY rowid`,
          )
          .bind(row.id),
        ctx.db
          .prepare(
            `WITH RECURSIVE ${TENANCY_OF('?1')}
             SELECT id, cluster_id AS clusterId, property_id AS propertyId, expense_id AS expenseId, kind, name,
                    content_type AS contentType, size_bytes AS sizeBytes, created_at AS createdAt, taken_on AS takenOn,
                    moment, room
             FROM files WHERE lease_id IN (SELECT id FROM tenancy) AND room IS NOT NULL ORDER BY created_at, rowid`,
          )
          .bind(row.id),
        ctx.db
          .prepare(
            `SELECT id, paper, title, created_at AS sentOn, booklet IS NOT NULL AS hasBooklet,
                    status = 'done' AS isSigned, done_at AS signedOn
             FROM signings
             WHERE lease_id = ?1 AND (status = 'done' OR (status = 'out' AND expires_at > ?2))
             ORDER BY created_at DESC, rowid DESC`,
          )
          .bind(row.id, ctx.now.toISOString()),
        ctx.db
          .prepare(`${SELECT_NOTICE} WHERE n.lease_id = ? ORDER BY n.given_on DESC, n.rowid DESC`)
          .bind(row.id),
        addressStatement(ctx.db, row),
      ]);
      const { owed, openSince } = standing(row, day);
      const booked = (entries?.results ?? []) as EntryRow[];
      const rules = STATE_RULES[row.state];
      const rentIsOpenSince = owed.find(
        ({ kind, cents, paidCents }) => kind === 'rent' && paidCents < cents,
      )?.on;
      return {
        ...present(row, day),
        ledger: owed.toReversed().map(({ kind, on, cents, paidCents, days }) => ({
          kind,
          on,
          amount: fromCents(cents),
          paid: fromCents(paidCents),
          days,
          note: kind === 'rent' ? null : (booked.find((e) => e.kind === kind && e.on === on)?.note ?? null),
        })),
        entries: booked.map(({ cents, ...entry }): RentEntry => ({ ...entry, amount: fromCents(cents) })),
        notices: ((notices?.results ?? []) as NoticeRow[]).map((notice) =>
          presentNotice(notice, tenancyBooks(row), day),
        ),
        messages: ((messages?.results ?? []) as MessageRow[]).map(presentMessage),
        condition: {
          notes: (notes?.results ?? []) as ConditionNote[],
          photos: (photos?.results ?? []) as ConditionPhoto[],
        },
        newAddresses: newAddressesOf(row, addresses?.results),
        keys: keysOf(row),
        moveIn: moveInOf(row, (papers?.results ?? []) as SignedRow[], day),
        lateFee:
          rules && openSince !== null && rentIsOpenSince
            ? {
                allowedFrom: lateFeeAllowedFrom(rules, rentIsOpenSince),
                most: fromCents(reasonableLateFeeCents(rules, row.rentCents, row.unitCount)),
                cite: rules.lateFee.cite,
                url: rules.lateFee.url,
              }
            : null,
      };
    },
  }),

  clusterChange({
    name: 'create_lease',
    description:
      'Add a lease, with its tenants and rent. ypuf then expects the rent every month and says when it is late.',
    input: z.strictObject({
      propertyId: id,
      unitId: id.nullable().optional().describe('Which unit, when the property has units'),
      ...requiredFields,
      ...optionalFields,
      today,
    }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'properties', input.propertyId),
    access: 'write',
    async change(ctx, { propertyId, today: day, ...fields }) {
      requireOrder(fields.startsOn, fields.endsOn);
      await requireUnit(ctx, propertyId, fields.unitId);
      const leaseId = crypto.randomUUID();
      const createdAt = ctx.now.toISOString();
      const row = insertValues({
        id: leaseId,
        cluster_id: ctx.clusterId,
        property_id: propertyId,
        due_day: 1,
        grace_days: USUAL_GRACE_DAYS,
        count_from: usualCountFrom(fields.startsOn, dayFor(ctx, day)),
        first_rent_cents: usualParts(newStay(fields), {
          rentCents: toCents(fields.rent),
          dueDay: fields.dueDay ?? 1,
        }).first,
        ...toColumns(fields),
        created_at: createdAt,
        updated_at: createdAt,
      });
      return {
        statements: [
          ctx.db
            .prepare(`INSERT INTO leases (${row.columns}) VALUES (${row.placeholders})`)
            .bind(...row.values),
        ],
        refused: notFound('property'),
        summary: `Add the lease of ${tenantNames(fields.tenants)}`,
        targetId: leaseId,
        result: { id: leaseId },
      };
    },
  }),

  clusterChange({
    name: 'update_lease',
    description:
      'Change a lease. Send only the fields to change. Tenants are replaced as a whole. Null for endsOn makes it month to month. For a new term or a new rent, use renew_lease so that earlier months keep the old rent.',
    input: z.strictObject({
      leaseId: id,
      unitId: id.nullable().optional(),
      ...z.object(requiredFields).partial().shape,
      ...optionalFields,
      rekeyedOn: date.nullable().optional().describe('The day the locks were changed for this tenant'),
    }),
    role: 'manager',
    findCluster: (db, input) => leaseClusterOf(db, input.leaseId),
    access: 'write',
    async change(ctx, { leaseId, ...fields }) {
      const before = await findLease(ctx, leaseId);
      const { set, values } = assignments({
        ...recounted(before, fields, dayFor(ctx, undefined)),
        ...toColumns(fields),
      });
      const now = ctx.now.toISOString();
      requireOrder(
        fields.startsOn ?? before.startsOn,
        fields.endsOn === undefined ? before.endsOn : fields.endsOn,
      );
      await requireUnit(ctx, before.propertyId, fields.unitId);
      return {
        statements: [
          ctx.db
            .prepare(`UPDATE leases SET ${set}, updated_at = ? WHERE id = ? AND cluster_id = ?`)
            .bind(...values, now, leaseId, ctx.clusterId),
          ...(fields.tenants ? [readdress(ctx, leaseId, fields.tenants)] : []),
        ],
        refused: notFound('lease'),
        summary: `Edit the lease of ${tenantNames(tenantsOf(before))}`,
        targetId: leaseId,
        before,
        result: { id: leaseId },
      };
    },
  }),

  clusterChange({
    name: 'renew_lease',
    description:
      'Start a new term with the same tenants, with a new end or a new rent. The old lease ends the day before, and keeps its ledger. The deposit moves along.',
    input: z.strictObject({
      leaseId: id,
      startsOn: date.describe('First day of the new term'),
      endsOn: date.nullable().describe('Null when it goes from month to month'),
      rent: positivePrice.optional().describe('Leave out to keep the rent'),
    }),
    role: 'manager',
    findCluster: (db, input) => leaseClusterOf(db, input.leaseId),
    access: 'write',
    async change(ctx, { leaseId, startsOn, endsOn, rent }) {
      requireOrder(startsOn, endsOn);
      const old = await findLease(ctx, leaseId);
      if (startsOn <= old.startsOn) {
        throw new AppError('invalid_input', 'The new term has to start after the old one did.');
      }
      const renewalId = crypto.randomUUID();
      const now = ctx.now.toISOString();
      return {
        statements: [
          ctx.db
            .prepare(
              `INSERT INTO leases
                 (id, cluster_id, property_id, unit_id, tenants_json, starts_on, ends_on, rent_cents, due_day,
                  count_from, grace_days, deposit_cents, renews_id, rekeyed_on, move_in_json, notes, created_at,
                  updated_at)
               SELECT ?1, cluster_id, property_id, unit_id, tenants_json, ?2, ?3, COALESCE(?4, rent_cents), due_day,
                      ?2, grace_days, deposit_cents, id, rekeyed_on, move_in_json, notes, ?5, ?5
               FROM leases l WHERE id = ?6 AND cluster_id = ?7 AND moved_out_on IS NULL
                 AND NOT EXISTS (SELECT 1 FROM leases WHERE renews_id = l.id)`,
            )
            .bind(
              renewalId,
              startsOn,
              endsOn,
              rent === undefined ? null : toCents(rent),
              now,
              leaseId,
              ctx.clusterId,
            ),
          ctx.db
            .prepare(
              `UPDATE leases SET ends_on = date(?1, '-1 day'), updated_at = ?2
               WHERE id = ?3 AND EXISTS (SELECT 1 FROM leases WHERE id = ?4)`,
            )
            .bind(startsOn, now, leaseId, renewalId),
        ],
        refused: new AppError('conflict', 'This lease was already renewed, or the tenant moved out.'),
        summary: `Renew the lease of ${tenantNames(tenantsOf(old))}`,
        targetId: renewalId,
        before: old,
        result: { id: renewalId },
      };
    },
  }),

  clusterChange({
    name: 'end_lease',
    description:
      'Record that the tenants moved out. Rent stops, and the clock for returning the deposit starts. Send null for movedOutOn to take it back.',
    input: z.strictObject({
      leaseId: id,
      movedOutOn: date.nullable(),
      lastRent: price
        .nullable()
        .optional()
        .describe(
          'What they pay for the month they leave, when that isn’t a whole one. Leave out for their share of the rent by days, up to the end of the lease when they leave before it. Null for the usual rent',
        ),
      forwardingAddress: line(300).nullable().optional().describe('Where to send the deposit'),
    }),
    role: 'manager',
    findCluster: (db, input) => leaseClusterOf(db, input.leaseId),
    access: 'write',
    async change(ctx, { leaseId, movedOutOn, lastRent, forwardingAddress }) {
      const before = await findLease(ctx, leaseId);
      const isSameDay = movedOutOn === before.movedOutOn;
      const usual = isSameDay
        ? before.lastRentCents
        : usualParts({ ...stayOf(before), movedOutOn }, before).last;
      const { set, values } = assignments(
        withoutUndefined({
          moved_out_on: movedOutOn,
          last_rent_cents:
            lastRent === undefined || movedOutOn === null ? usual : lastRent && toCents(lastRent),
          forwarding_address: forwardingAddress,
        }),
      );
      const names = tenantNames(tenantsOf(before));
      return {
        statements: [
          ctx.db
            .prepare(
              `UPDATE leases SET ${set}, updated_at = ? WHERE id = ? AND cluster_id = ? AND deposit_settled_on IS NULL
                 AND NOT EXISTS (SELECT 1 FROM leases AS later WHERE later.renews_id = leases.id)`,
            )
            .bind(...values, ctx.now.toISOString(), leaseId, ctx.clusterId),
        ],
        refused: new AppError('conflict', 'This lease was renewed, or its deposit is already settled.'),
        summary: movedOutOn === null ? `Cancel the move-out of ${names}` : `Record the move-out of ${names}`,
        targetId: leaseId,
        before,
        result: { id: leaseId },
      };
    },
  }),

  clusterChange({
    name: 'settle_deposit',
    description:
      'Record that the deposit was returned, and what was kept and why. This sends no money. What was kept counts as income. Normal wear and tear may not be deducted.',
    input: z.strictObject({
      leaseId: id,
      settledOn: date.nullable().describe('Null to take it back'),
      deductions: z
        .array(z.strictObject({ what: line(200), amount: positivePrice }))
        .max(50)
        .default([]),
    }),
    role: 'manager',
    findCluster: (db, input) => leaseClusterOf(db, input.leaseId),
    access: 'write',
    async change(ctx, { leaseId, settledOn, deductions }) {
      const before = await findLease(ctx, leaseId);
      const kept = deductions.map(({ what, amount }) => ({ what, cents: toCents(amount) }));
      if (kept.reduce((sum, { cents }) => sum + cents, 0) > before.depositCents) {
        throw new AppError('invalid_input', 'The deductions add up to more than the deposit.');
      }
      return {
        statements: [
          ctx.db
            .prepare(
              `UPDATE leases SET deposit_settled_on = ?, deductions_json = ?, updated_at = ?
               WHERE id = ? AND cluster_id = ? AND moved_out_on IS NOT NULL`,
            )
            .bind(
              settledOn,
              JSON.stringify(settledOn === null ? [] : kept),
              ctx.now.toISOString(),
              leaseId,
              ctx.clusterId,
            ),
        ],
        refused: new AppError('conflict', 'Record the move-out first.'),
        summary: `Settle the deposit of ${tenantNames(tenantsOf(before))}`,
        targetId: leaseId,
        before,
        result: { id: leaseId },
      };
    },
  }),

  clusterChange({
    name: 'delete_lease',
    description:
      'Permanently delete a lease with its payments and messages. For tenants who left, use end_lease instead, so the records stay.',
    input: z.strictObject({ leaseId: id }),
    role: 'admin',
    findCluster: (db, input) => leaseClusterOf(db, input.leaseId),
    access: 'approval',
    async change(ctx, { leaseId }) {
      const before = await findLease(ctx, leaseId);
      const payments = (JSON.parse(before.entriesJson) as LedgerEntry[]).filter(
        ({ kind }) => kind === 'payment',
      );
      return {
        statements: [
          ctx.db.prepare('DELETE FROM leases WHERE id = ? AND cluster_id = ?').bind(leaseId, ctx.clusterId),
        ],
        refused: notFound('lease'),
        summary: `Delete the lease of ${tenantNames(tenantsOf(before))}${alongWith([payments.length, 'payment'])}`,
        targetId: leaseId,
        before,
        result: { deleted: true, payments: countOf(payments.length, 'payment') },
      };
    },
  }),
];
