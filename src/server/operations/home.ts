import { z } from 'zod';
import { type EveryMonths, isAddedTaxBill } from '../../shared/bills.ts';
import type { CategoryId } from '../../shared/categories.ts';
import { daysAfter, MS_PER_DAY } from '../../shared/dates.ts';
import {
  type Asked,
  type BillNeed,
  type Handled,
  type Home,
  type HomeProperty,
  type Invitation,
  MAILBOX_KEY,
  type Need,
  needKey,
  type OfferNeed,
  type ReceiptNeed,
  type RequestNeed,
  type WaitingDrafts,
  type YearSoFar,
} from '../../shared/home.ts';
import { fromCents } from '../../shared/money.ts';
import { byUrgency } from '../../shared/questions.ts';
import { waitsUntil } from '../../shared/when.ts';
import { propertyUsage } from '../accounts.ts';
import { type BackupRow, isRunning } from '../backup.ts';
import { type AccountContext, APPLICANT_NAME, SIGNING_NAME, STICKER_NAME } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import { accountChange, accountRead } from '../operation.ts';
import { taxNeeds } from '../taxes/checks.ts';
import { applicationNeeds } from './applications.ts';
import { equipmentNeeds } from './equipment.ts';
import { filesOf } from './expenses.ts';
import { date, line } from './fields.ts';
import { FILE_RECEIPT, firstOffer, type OfferAt, offerStatements } from './habits.ts';
import { leaseNeeds } from './leases.ts';
import { INVITATIONS_FOR_PERSON } from './members.ts';
import { messageNeeds } from './messages.ts';
import { type AtProperty, MINE, type NeedSource } from './needs.ts';
import { outsideStatement, readOutside } from './outside.ts';
import { repairNeeds } from './repairs.ts';
import { signingNeeds } from './signing.ts';

/** Texas tax bills arrive by December and are due January 31. This leaves time to plan for one. */
const DAYS_AHEAD = 45;
/** Storage companies have bad days. One failed backup fixes itself the next day. */
const FAILURES_BEFORE_TELLING = 2;
type PropertyRow = Omit<HomeProperty, 'house' | 'needs' | 'outside' | 'spent'> & { houseJson: string | null };
type RequestRow = Omit<RequestNeed, 'kind' | 'amount'> & { propertyId: string | null };
type BackupHealth = Pick<BackupRow, 'problem' | 'failures' | 'nextAt' | 'busyUntil'>;
type SpendingRow = AtProperty<{ category: CategoryId; cents: number }>;

const MOST_HANDLED = 50;
/** Tenants and applicants show up in the log under these names. What they do isn't done for the owner. */
const PEOPLE_WITH_A_LINK = [STICKER_NAME, SIGNING_NAME, APPLICANT_NAME];

function query(ctx: AccountContext, sql: string, ...values: string[]): D1PreparedStatement {
  return ctx.db.prepare(sql).bind(ctx.actor.userId, ...values);
}

type BillRow = Omit<AtProperty<BillNeed>, 'kind' | 'amount' | 'estimate' | 'isAdded'> & {
  vendor: string | null;
  everyMonths: EveryMonths | null;
  cents: number | null;
  estimateCents: number | null;
};
/** One that pays itself needs nobody. */
const DUE_BILLS = `
  SELECT id, property_id AS propertyId, title, category, amount_cents AS cents, estimate_cents AS estimateCents,
         due_on AS due, vendor, every_months AS everyMonths FROM bills
  WHERE cluster_id IN (${MINE}) AND expense_id IS NULL AND pays_itself = 0 AND due_on <= ?2`;
function toBillNeed({ cents, estimateCents, vendor, everyMonths, ...bill }: BillRow): AtProperty<BillNeed> {
  const amount = cents === null ? null : fromCents(cents);
  return {
    kind: 'bill',
    ...bill,
    amount,
    estimate: amount === null && estimateCents !== null ? fromCents(estimateCents) : null,
    isAdded: isAddedTaxBill({ ...bill, amount, vendor, everyMonths, expenseId: null }),
  };
}
const billNeeds: NeedSource = {
  statement: (ctx, today) =>
    query(ctx, `${DUE_BILLS} AND property_id IS NOT NULL`, daysAfter(today, DAYS_AHEAD)),
  read: (rows) => (rows as BillRow[]).map(toBillNeed),
};

type ReceiptRow = Omit<AtProperty<ReceiptNeed>, 'kind' | 'due' | 'amount'> & { cents: number };
const receiptNeeds: NeedSource = {
  statement: (ctx) =>
    query(
      ctx,
      `SELECT id, property_id AS propertyId, COALESCE(description, vendor, 'An improvement') AS title,
              amount_cents AS cents, spent_on AS spentOn
       FROM expenses e
       WHERE cluster_id IN (${MINE}) AND property_id IS NOT NULL AND category = 'improvement'
         AND amount_cents > 0 AND no_receipt = 0
         AND NOT EXISTS (SELECT 1 FROM files WHERE ${filesOf('e')})`,
    ),
  read: (rows) =>
    (rows as ReceiptRow[]).map(({ cents, ...expense }) => ({
      kind: 'receipt',
      ...expense,
      amount: fromCents(cents),
      due: null,
    })),
};

const withoutPlace = ({ propertyId: _property, clusterId: _cluster, ...offer }: OfferAt): OfferNeed => offer;

/** Everything that can light a window, except what agents ask for, and what ypuf offers. */
const NEED_SOURCES = [
  billNeeds,
  receiptNeeds,
  leaseNeeds,
  messageNeeds,
  repairNeeds,
  equipmentNeeds,
  signingNeeds,
  applicationNeeds,
  taxNeeds,
];

async function loadRows(ctx: AccountContext, today: string) {
  const [
    properties,
    spending,
    requests,
    unfiled,
    invitations,
    drafts,
    backup,
    shared,
    outside,
    putOff,
    handled,
    billOffers,
    reminderOffers,
    storeOffers,
    ...needs
  ] = await ctx.db.batch([
    query(
      ctx,
      `SELECT p.id, p.cluster_id AS clusterId, m.role, p.street, p.city, p.state, p.zip, p.kind, p.building, p.nickname,
              p.house_json AS houseJson, (SELECT count(*) FROM units WHERE property_id = p.id) AS unitCount
       FROM properties p JOIN memberships m ON m.cluster_id = p.cluster_id AND m.user_id = ?1
       ORDER BY p.created_at, p.rowid`,
    ),
    query(
      ctx,
      `SELECT property_id AS propertyId, category, sum(amount_cents) AS cents FROM expenses
       WHERE cluster_id IN (${MINE}) AND property_id IS NOT NULL AND substr(spent_on, 1, 4) = ?2
       GROUP BY property_id, category`,
      today.slice(0, 4),
    ),
    query(
      ctx,
      `SELECT a.id, a.summary AS title, a.agent_name AS agent, a.expires_at AS due,
              COALESCE(
                a.input_json ->> 'propertyId',
                (SELECT property_id FROM bills WHERE id = a.input_json ->> 'billId'),
                (SELECT property_id FROM listings WHERE id = COALESCE(
                  a.input_json ->> 'listingId',
                  (SELECT listing_id FROM applications WHERE id = a.input_json ->> 'applicationId')
                )),
                (SELECT property_id FROM expenses WHERE id = COALESCE(a.input_json ->> 'expenseId', f.expense_id)),
                (SELECT property_id FROM repairs WHERE id = a.input_json ->> 'repairId'),
                (SELECT property_id FROM stickers WHERE id = a.input_json ->> 'stickerId'),
                (SELECT property_id FROM equipment WHERE id = a.input_json ->> 'equipmentId'),
                f.property_id,
                (SELECT property_id FROM leases WHERE id = COALESCE(
                  a.input_json ->> 'leaseId',
                  (SELECT lease_id FROM notices WHERE id = a.input_json ->> 'noticeId'),
                  (SELECT lease_id FROM rent_entries WHERE id = a.input_json ->> 'entryId'),
                  (SELECT lease_id FROM messages WHERE id = a.input_json ->> 'messageId')
                ))
              ) AS propertyId
       FROM approvals a LEFT JOIN files f ON f.id = a.input_json ->> 'fileId'
       WHERE a.cluster_id IN (${MINE}) AND a.status = 'pending' AND a.expires_at > ?2
       ORDER BY a.created_at, a.rowid`,
      ctx.now.toISOString(),
    ),
    query(
      ctx,
      `SELECT count(*) AS count FROM files
       WHERE cluster_id IN (${MINE}) AND kind = 'receipt' AND expense_id IS NULL AND property_id IS NULL`,
    ),
    query(ctx, INVITATIONS_FOR_PERSON),
    query(
      ctx,
      `SELECT cluster_id AS clusterId, CASE WHEN count(DISTINCT agent_name) = 1 THEN min(agent_name) END AS agent,
              sum(kind = 'property') AS properties, sum(kind = 'expense') AS expenses
       FROM drafts WHERE cluster_id IN (${MINE} AND role <> 'viewer')
       GROUP BY cluster_id ORDER BY min(created_at)`,
    ),
    query(
      ctx,
      `SELECT problem, failures, next_run_at AS nextAt, busy_until AS busyUntil FROM backups WHERE user_id = ?1`,
    ),
    query(ctx, `${DUE_BILLS} AND property_id IS NULL ORDER BY due_on`, daysAfter(today, DAYS_AHEAD)),
    outsideStatement(ctx, today),
    query(ctx, 'SELECT need, until FROM put_off WHERE user_id = ?1'),
    query(
      ctx,
      `SELECT id, summary, agent_name AS agent, created_at AS at,
              (SELECT e.id FROM expenses e JOIN memberships m ON m.cluster_id = e.cluster_id AND m.user_id = ?1
               WHERE m.role IN ('manager', 'admin') AND e.id = CASE operation WHEN '${FILE_RECEIPT}' THEN target_id
                 WHEN 'pay_bill' THEN (SELECT expense_id FROM bills WHERE id = target_id) END) AS expenseId,
              CASE operation WHEN 'pay_bill' THEN target_id END AS billId
         FROM activity_log
         WHERE cluster_id IN (${MINE}) AND agent_name IS NOT NULL AND created_at >= ?2
           AND agent_name NOT IN (SELECT value FROM json_each(?3))
         ORDER BY created_at DESC, rowid DESC LIMIT ${MOST_HANDLED}`,
      daysAfter(today, -1),
      JSON.stringify(PEOPLE_WITH_A_LINK),
    ),
    ...offerStatements(ctx, today),
    ...NEED_SOURCES.map((source) => source.statement(ctx, today)),
  ]);
  return {
    properties: (properties?.results ?? []) as PropertyRow[],
    spending: (spending?.results ?? []) as SpendingRow[],
    needs: NEED_SOURCES.flatMap((source, i) => source.read(needs[i]?.results ?? [], today)),
    offer: firstOffer([billOffers?.results, reminderOffers?.results, storeOffers?.results]),
    outside: readOutside(outside?.results ?? []),
    putOff: new Map(
      ((putOff?.results ?? []) as { need: string; until: string }[]).map((one) => [one.need, one.until]),
    ),
    handled: (handled?.results ?? []) as unknown as Handled[],
    requests: (requests?.results ?? []) as RequestRow[],
    unfiledReceipts: (unfiled?.results[0] as { count: number } | undefined)?.count ?? 0,
    invitations: (invitations?.results ?? []) as Invitation[],
    drafts: (drafts?.results ?? []) as WaitingDrafts[],
    sharedBills: ((shared?.results ?? []) as BillRow[]).map(toBillNeed),
    backup: backup?.results[0] as BackupHealth | undefined,
  };
}

function backupProblem(backup: BackupHealth, now: Date): string | null {
  if (isRunning(backup, now)) return null;
  if (backup.failures >= FAILURES_BEFORE_TELLING) return backup.problem;
  const isLate = now.getTime() - Date.parse(backup.nextAt) > MS_PER_DAY;
  return isLate ? "It's more than a day late. You can start it yourself." : null;
}

function yearSoFar(rows: SpendingRow[]): YearSoFar {
  const sum = (some: SpendingRow[]) => some.reduce((cents, row) => cents + row.cents, 0);
  const inCategory = (category: CategoryId) => sum(rows.filter((row) => row.category === category));
  const [total, taxes, insurance, repairs] = [
    sum(rows),
    inCategory('taxes'),
    inCategory('insurance'),
    inCategory('repairs'),
  ];
  return {
    total: fromCents(total),
    taxes: fromCents(taxes),
    insurance: fromCents(insurance),
    repairs: fromCents(repairs),
    everythingElse: fromCents(total - taxes - insurance - repairs),
  };
}

function toRequest({ propertyId: _, ...row }: RequestRow): RequestNeed {
  return { kind: 'request', amount: null, ...row };
}

export async function readHome(ctx: AccountContext, today: string): Promise<Home> {
  const [rows, { limit, used }] = await Promise.all([loadRows(ctx, today), propertyUsage(ctx)]);
  const isAt = (propertyId: string) => (row: { propertyId: string | null }) => row.propertyId === propertyId;

  const asked = <Kind extends Need>(need: Kind): Kind & Pick<Asked, 'waitsUntil'> => ({
    ...need,
    waitsUntil: waitsUntil(need, today, rows.putOff.get(needKey(need)) ?? null),
  });

  const homes = rows.properties.map(({ houseJson, ...property }): HomeProperty => {
    const here = isAt(property.id);
    const needs = rows.needs.filter(here).map(({ propertyId: _, ...need }): Need => need);
    const requests = rows.requests.filter(here).map(toRequest);
    const offers = rows.offer?.propertyId === property.id ? [withoutPlace(rows.offer)] : [];
    return {
      ...property,
      house: houseJson === null ? null : JSON.parse(houseJson),
      needs: [...needs, ...requests, ...offers].map(asked).sort(byUrgency),
      outside: rows.outside.filter(here).map(({ outside }) => outside),
      spent: yearSoFar(rows.spending.filter(here)),
    };
  });

  const drawn = new Set(homes.map((home) => home.id));
  const mailWaits = rows.putOff.get(MAILBOX_KEY) ?? today;
  return {
    year: Number(today.slice(0, 4)),
    homes: homes.toSorted((a, b) => byUrgency(a.needs[0], b.needs[0])),
    mailbox: {
      drafts: rows.drafts,
      unfiledReceipts: rows.unfiledReceipts,
      requests: rows.requests.filter((row) => !drawn.has(row.propertyId ?? '')).map(toRequest),
      bills: rows.sharedBills.map(({ propertyId: _, ...need }) => asked(need)),
      invitations: rows.invitations,
      backupProblem: rows.backup ? backupProblem(rows.backup, ctx.now) : null,
      waitsUntil: mailWaits > today ? mailWaits : null,
    },
    handled: rows.handled,
    propertyLimit: limit,
    propertiesUsed: used,
  };
}

export const homeOperation = accountRead({
  name: 'get_home',
  description:
    "What needs the owner now, across all of their properties. That is bills due soon, improvements with no receipt, repairs that tenants reported or that are urgent, and requests from agents, in the order to handle them. Bills that pay themselves are left out. The mailbox holds what belongs to no property, such as a bill that covers all of them, drafted records to check, or why the automatic backup keeps failing. Also what someone would see outside each one today, such as a repair visit or moving day, and what it has cost this year. This is what the owner's home screen shows. It only brings up what has no waitsUntil, and the rest on that day. handled is what happened by itself since yesterday.",
  input: z.strictObject({ today: date.optional().describe("The person's own date. Leave out to use UTC.") }),
  read: (ctx, input): Promise<Home> => readHome(ctx, input.today ?? ctx.now.toISOString().slice(0, 10)),
});

const MOST_DAYS_OFF = 31;

export const putOffOperation = accountChange({
  name: 'put_off_needs',
  description:
    'Bring something up another day. It leaves the home screen until then, for this person only, and nothing else about it changes. Only when they say so, such as “remind me next week”.',
  input: z.strictObject({
    needs: z
      .array(line(200))
      .min(1)
      .max(100)
      .describe('From get_home: the kind and the id of each, such as "bill:1234". The mailbox is "mailbox"'),
    until: date.nullable().describe('The day it comes back, up to a month away. Null to bring it up now'),
  }),
  access: 'write',
  async change(ctx, { needs, until }) {
    const day = ctx.now.toISOString().slice(0, 10);
    // It can still be yesterday where the person is.
    if (until !== null && (until < daysAfter(day, -1) || until > daysAfter(day, MOST_DAYS_OFF))) {
      throw new AppError('invalid_input', 'Pick a day within the next month.');
    }
    return {
      statements: [
        ctx.db
          .prepare(
            `INSERT INTO put_off (user_id, need, until)
             SELECT ?1, value, ?2 FROM json_each(?3) WHERE true
             ON CONFLICT (user_id, need) DO UPDATE SET until = excluded.until`,
          )
          .bind(ctx.actor.userId, until ?? daysAfter(day, -1), JSON.stringify(needs)),
      ],
      refused: notFound('home'),
      summary: null,
      targetId: ctx.actor.userId,
      result: { until },
    };
  },
});
