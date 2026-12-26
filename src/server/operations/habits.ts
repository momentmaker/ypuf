import { z } from 'zod';
import type { EveryMonths } from '../../shared/bills.ts';
import type { CategoryId } from '../../shared/categories.ts';
import { daysAfter } from '../../shared/dates.ts';
import { dayOf, localDate } from '../../shared/format.ts';
import {
  NEAR_DAYS,
  NEVER_BY_ITSELF,
  type SentReminder,
  TIMES_THE_SAME,
  usualWait,
} from '../../shared/habits.ts';
import type { OfferNeed } from '../../shared/home.ts';
import { FREEZE_RULE_WORDS, reminderRuleWords, VISIT_RULE_WORDS } from '../../shared/house-rules.ts';
import { REMINDER_SUBJECT } from '../../shared/letters.ts';
import { fromCents } from '../../shared/money.ts';
import type { Habits, StoreHabit } from '../../shared/records.ts';
import { HOME_TIME_ZONE } from '../../shared/report.ts';
import { type AccountContext, AUTOPAY_NAME, YPUF_NAME } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import { type Change, clusterChange, clusterRead } from '../operation.ts';
import { LAST_ZONE } from '../time-zones.ts';
import { id } from './fields.ts';
import { writeRule } from './house-rules.ts';
import type { AtProperty } from './needs.ts';
import { clusterOf } from './sql.ts';

/** What the log calls a receipt that ypuf filed by itself. */
export const FILE_RECEIPT = 'file_receipt';
const YEAR = 365;
const NEVER = '9999-12-31';

/** What a no is remembered by. In SQL, so that it's the same wherever it's compared. */
const ABOUT = {
  reminders: "'reminders'",
  bill: (bill: string) => `'bill ' || ${bill}.property_id || ' ' || lower(trim(${bill}.title))`,
  store: (vendor: string) => `'store ' || lower(trim(${vendor}))`,
};

const inRole = (roles: string) =>
  `(SELECT cluster_id FROM memberships WHERE user_id = ?1 AND role IN (${roles}))`;
const MANAGED = inRole("'manager', 'admin'");
const RUN = inRole("'admin'");

/** Nothing was ever said about it, and nothing about anything else since the day in ?3. One offer a day is enough. */
const isOpen = (cluster: string, about: string) =>
  `NOT EXISTS (SELECT 1 FROM habits h WHERE h.cluster_id = ${cluster}
     AND (h.about = ${about} OR h.updated_at >= ?3))`;

export type OfferAt = AtProperty<OfferNeed> & { clusterId: string };

interface Days {
  today: string;
  quietSince: string;
}

interface OfferSource {
  statement: (ctx: AccountContext, days: Days) => D1PreparedStatement;
  read: (rows: unknown[]) => OfferAt[];
}

const onItsDay = (bill: string) =>
  `${bill}.pays_itself = 0 AND ${bill}.amount_cents = next.amount_cents AND EXISTS (
     SELECT 1 FROM expenses e WHERE e.id = ${bill}.expense_id
       AND abs(julianday(e.spent_on) - julianday(${bill}.due_on)) <= ${NEAR_DAYS}
       AND ${bill}.amount_cents = COALESCE(
         (SELECT sum(amount_cents) FROM expenses WHERE payment_id = e.payment_id), e.amount_cents))`;

const PAID = Array.from({ length: TIMES_THE_SAME }, (_, i) => `paid${i + 1}`);

type BillRow = Pick<OfferAt, 'id' | 'clusterId' | 'propertyId' | 'title'> & {
  cents: number;
  everyMonths: EveryMonths;
};

/** The same bill, paid on its day time after time. Not while the next one is due, because a yes would call it paid. */
const billOffers: OfferSource = {
  statement: (ctx, { today, quietSince }) =>
    ctx.db
      .prepare(
        `SELECT next.id, next.cluster_id AS clusterId, next.property_id AS propertyId, next.title,
                next.amount_cents AS cents, next.every_months AS everyMonths
         FROM bills next ${PAID.map((bill, i) => `JOIN bills ${bill} ON ${bill}.id = ${PAID[i - 1] ?? 'next'}.previous_id`).join(' ')}
         WHERE next.cluster_id IN ${MANAGED} AND next.property_id IS NOT NULL AND next.expense_id IS NULL
           AND next.pays_itself = 0 AND next.every_months IS NOT NULL AND next.due_on > ?2
           AND ${PAID.map(onItsDay).join(' AND ')}
           AND ${isOpen('next.cluster_id', ABOUT.bill('next'))}
         ORDER BY next.due_on, next.id`,
      )
      .bind(ctx.actor.userId, today, quietSince),
  read: (rows) =>
    (rows as BillRow[]).map(({ cents, everyMonths, ...bill }) => ({
      kind: 'offer',
      ...bill,
      amount: fromCents(cents),
      due: null,
      offer: { kind: 'bill', everyMonths },
    })),
};

type ReminderRow = Pick<OfferAt, 'clusterId' | 'propertyId'> & { sentAt: string; dueDay: number };

/** The owner wrote to late tenants with the usual words, again and again. */
const reminderOffers: OfferSource = {
  statement: (ctx, { today, quietSince }) =>
    ctx.db
      .prepare(
        `SELECT * FROM (
           SELECT m.cluster_id AS clusterId, l.property_id AS propertyId, l.due_day AS dueDay, m.sent_at AS sentAt,
                  row_number() OVER (PARTITION BY m.cluster_id ORDER BY m.sent_at DESC) AS nth
           FROM messages m JOIN leases l ON l.id = m.lease_id
           WHERE m.cluster_id IN ${RUN} AND m.agent_name IS NULL AND m.sent_at >= ?2
             AND substr(m.subject, 1, length(?4)) = ?4
             AND NOT EXISTS (SELECT 1 FROM house_rules r
                             WHERE r.cluster_id = m.cluster_id AND r.reminder_days IS NOT NULL)
             AND EXISTS (SELECT 1 FROM leases now, json_each(now.tenants_json) tenant
                         WHERE now.cluster_id = m.cluster_id AND now.moved_out_on IS NULL
                           AND tenant.value ->> 'email' IS NOT NULL)
             AND ${isOpen('m.cluster_id', ABOUT.reminders)})
         WHERE nth <= ${TIMES_THE_SAME} ORDER BY clusterId, nth`,
      )
      .bind(ctx.actor.userId, daysAfter(today, -YEAR), quietSince, REMINDER_SUBJECT),
  read: (rows) => {
    const sent = Map.groupBy(rows as ReminderRow[], ({ clusterId }) => clusterId);
    return [...sent].flatMap(([clusterId, reminders]): OfferAt[] => {
      const [last] = reminders;
      if (!last || reminders.length < TIMES_THE_SAME) return [];
      const days = usualWait(
        reminders.map(
          ({ sentAt, dueDay }): SentReminder => ({ sentOn: dayOf(sentAt, HOME_TIME_ZONE), dueDay }),
        ),
      );
      return [
        {
          kind: 'offer',
          id: clusterId,
          clusterId,
          propertyId: last.propertyId,
          title: '',
          amount: null,
          due: null,
          offer: { kind: 'reminders', days },
        },
      ];
    });
  },
};

type StoreRow = Pick<OfferAt, 'id' | 'clusterId' | 'propertyId' | 'title'> & {
  category: CategoryId;
  name: string | null;
};

const NOT_BY_ITSELF = NEVER_BY_ITSELF.map((category) => `'${category}'`).join();

/** Receipts from one store that all went to the same place. With a bill that comes again, each may be for that one. */
const storeOffers: OfferSource = {
  statement: (ctx, { today, quietSince }) =>
    ctx.db
      .prepare(
        `SELECT last.id, last.cluster_id AS clusterId, last.property_id AS propertyId, last.vendor AS title,
                last.category, n.name
         FROM (
           SELECT cluster_id, lower(trim(vendor)) AS store, max(CASE nth WHEN 1 THEN id END) AS lastId
           FROM (
             SELECT e.*, row_number() OVER (
                      PARTITION BY e.cluster_id, lower(trim(e.vendor)) ORDER BY e.created_at DESC, e.rowid DESC) AS nth
             FROM expenses e
             WHERE e.cluster_id IN ${MANAGED} AND e.vendor IS NOT NULL AND e.payment_id IS NULL
               AND e.amount_cents > 0 AND e.created_at >= ?2
               AND EXISTS (SELECT 1 FROM files f WHERE f.expense_id = e.id AND f.kind = 'receipt'))
           WHERE nth <= ${TIMES_THE_SAME}
           GROUP BY cluster_id, store
           HAVING count(*) = ${TIMES_THE_SAME} AND count(DISTINCT category) = 1
             AND count(DISTINCT COALESCE(name_id, '')) = 1 AND count(DISTINCT COALESCE(property_id, '')) = 1) same
         JOIN expenses last ON last.id = same.lastId LEFT JOIN expense_names n ON n.id = last.name_id
         WHERE last.property_id IS NOT NULL AND last.category NOT IN (${NOT_BY_ITSELF})
           AND NOT EXISTS (SELECT 1 FROM bills b WHERE b.cluster_id = last.cluster_id AND b.expense_id IS NULL
                             AND b.every_months IS NOT NULL
                             AND lower(trim(COALESCE(b.vendor, b.title))) = lower(trim(last.vendor)))
           AND ?4 = 1
           AND EXISTS (SELECT 1 FROM receipt_reading WHERE user_id = ?1 AND is_on = 1)
           AND ${isOpen('last.cluster_id', ABOUT.store('last.vendor'))}
         ORDER BY last.created_at, last.id`,
      )
      .bind(ctx.actor.userId, daysAfter(today, -YEAR), quietSince, Number(ctx.readReceipt !== null)),
  read: (rows) =>
    (rows as StoreRow[]).map(({ category, name, ...store }) => ({
      kind: 'offer',
      ...store,
      amount: null,
      due: null,
      offer: { kind: 'store', category, name },
    })),
};

const OFFERS = [billOffers, reminderOffers, storeOffers];

const statementsFor = (ctx: AccountContext, days: Days): D1PreparedStatement[] =>
  OFFERS.map((source) => source.statement(ctx, days));

export const offerStatements = (ctx: AccountContext, today: string): D1PreparedStatement[] =>
  statementsFor(ctx, { today, quietSince: today });

/** The one offer to bring up, out of what `offerStatements` found. */
export const firstOffer = (results: (unknown[] | undefined)[]): OfferAt | undefined =>
  OFFERS.flatMap((source, i) => source.read(results[i] ?? []))[0];

async function findOffer(ctx: AccountContext, clusterId: string, offerId: string): Promise<OfferAt> {
  // It was on their screen. So this takes the earliest day that it still is anywhere, and no other answer matters.
  const days = { today: localDate(ctx.now, LAST_ZONE), quietSince: NEVER };
  const results = await ctx.db.batch(statementsFor(ctx, days));
  const offers = OFFERS.flatMap((source, i) => source.read(results[i]?.results ?? []));
  const offer = offers.find((one) => one.id === offerId && one.clusterId === clusterId);
  if (!offer) throw new AppError('conflict', 'This offer is over. Look again.');
  return offer;
}

/** `from` gives `about`, and after a yes to a store, how its receipts get filed. */
function remember(
  ctx: AccountContext,
  { clusterId, id: offerId, offer }: OfferAt,
  { habitId, isOn }: { habitId: string; isOn: boolean },
): D1PreparedStatement {
  const from = {
    bill: `SELECT ${ABOUT.bill('b')} AS about, NULL AS store, NULL AS category, NULL AS name_id, NULL AS property_id
           FROM bills b WHERE b.id = ?3 AND b.cluster_id = ?2`,
    reminders: `SELECT ${ABOUT.reminders} AS about, NULL AS store, NULL AS category, NULL AS name_id, NULL AS property_id
                WHERE ?3 = ?2`,
    store: `SELECT ${ABOUT.store('e.vendor')} AS about, CASE WHEN ?4 THEN trim(e.vendor) END AS store, e.category, e.name_id, e.property_id
            FROM expenses e WHERE e.id = ?3 AND e.cluster_id = ?2`,
  }[offer.kind];
  return ctx.db
    .prepare(
      `INSERT INTO habits (id, cluster_id, about, is_on, store, category, name_id, property_id, created_at, updated_at)
       SELECT ?1, ?2, about, ?4, store, category, name_id, property_id, ?5, ?5 FROM (${from}) WHERE true
       ON CONFLICT (cluster_id, about) DO NOTHING`,
    )
    .bind(habitId, clusterId, offerId, Number(isOn), ctx.now.toISOString());
}

/** What a yes turns on. A store needs nothing more than being remembered. Only when this answer was the first. */
function takeOver(
  ctx: AccountContext,
  { clusterId, id: offerId, offer }: OfferAt,
  habitId: string,
): D1PreparedStatement[] {
  if (offer.kind === 'bill') {
    return [
      ctx.db
        .prepare(
          `UPDATE bills SET pays_itself = 1, updated_at = ?1
           WHERE id = ?2 AND cluster_id = ?3 AND EXISTS (SELECT 1 FROM habits WHERE id = ?4)`,
        )
        .bind(ctx.now.toISOString(), offerId, clusterId, habitId),
    ];
  }
  return offer.kind === 'reminders'
    ? [
        writeRule(
          ctx,
          clusterId,
          { reminder_days: offer.days },
          { when: 'EXISTS (SELECT 1 FROM habits WHERE id = ?)', values: [habitId] },
        ),
      ]
    : [];
}

function summaryOf({ title, offer }: OfferAt): string {
  if (offer.kind === 'bill') return `Turn on writing down ${title} on its day`;
  if (offer.kind === 'store') return `Turn on filing receipts from ${title}`;
  return `Turn on “${reminderRuleWords(offer.days)}”`;
}

interface HabitRow extends Omit<StoreHabit, 'isOn'> {
  isOn: number;
}

const forgetHabit = (ctx: AccountContext, habitId: string, clusterId: string): D1PreparedStatement =>
  ctx.db.prepare('DELETE FROM habits WHERE id = ? AND cluster_id = ?').bind(habitId, clusterId);

export const habitOperations = [
  clusterChange({
    name: 'answer_offer',
    description:
      'Say yes or no when ypuf offers to do something from now on, after it was done three times the same way.',
    input: z.strictObject({
      clusterId: id,
      offerId: id.describe('From get_home'),
      isYes: z.boolean(),
    }),
    role: 'manager',
    findCluster: async (_db, input) => input.clusterId,
    access: 'person',
    async change(ctx, { clusterId, offerId, isYes }): Promise<Change<{ habitId: string }>> {
      const offer = await findOffer(ctx, clusterId, offerId);
      const habitId = crypto.randomUUID();
      return {
        statements: [
          remember(ctx, offer, { habitId, isOn: isYes }),
          ...(isYes ? takeOver(ctx, offer, habitId) : []),
        ],
        refused: new AppError('conflict', 'This offer is over. Look again.'),
        summary: isYes ? summaryOf(offer) : null,
        targetId: habitId,
        result: { habitId },
      };
    },
  }),

  clusterChange({
    name: 'take_back_answer',
    description: 'Take back an answer to an offer, so that ypuf stops what it began and offers it again.',
    input: z.strictObject({ clusterId: id, habitId: id }),
    role: 'manager',
    findCluster: async (_db, input) => input.clusterId,
    access: 'person',
    async change(ctx, { clusterId, habitId }) {
      const habit = await ctx.db
        .prepare('SELECT about, is_on AS isOn FROM habits WHERE id = ? AND cluster_id = ?')
        .bind(habitId, clusterId)
        .first<{ about: string; isOn: number }>();
      if (!habit) throw notFound('answer');
      const { about } = habit;
      const wasOn = habit.isOn === 1;
      if (about === 'reminders' && ctx.role !== 'admin') {
        throw new AppError('forbidden', 'Only an admin can change what ypuf writes to tenants.');
      }
      return {
        statements: [
          forgetHabit(ctx, habitId, clusterId),
          ...(wasOn && about.startsWith('bill ')
            ? [
                ctx.db
                  .prepare(
                    `UPDATE bills AS b SET pays_itself = 0, updated_at = ?1
                     WHERE cluster_id = ?2 AND expense_id IS NULL AND ${ABOUT.bill('b')} = ?3
                       AND NOT EXISTS (SELECT 1 FROM habits WHERE cluster_id = ?2 AND about = ?3)`,
                  )
                  .bind(ctx.now.toISOString(), clusterId, about),
              ]
            : []),
          ...(wasOn && about === 'reminders'
            ? [
                writeRule(
                  ctx,
                  clusterId,
                  { reminder_days: null },
                  {
                    when: 'NOT EXISTS (SELECT 1 FROM habits WHERE cluster_id = ? AND about = ?)',
                    values: [clusterId, about],
                  },
                ),
              ]
            : []),
        ],
        refused: notFound('answer'),
        summary: wasOn ? 'Take back what ypuf was to do by itself' : null,
        targetId: habitId,
        result: { habitId },
      };
    },
  }),

  clusterRead({
    name: 'get_habits',
    description:
      'What ypuf does by itself for single bills and stores, and when it last did each kind of thing.',
    input: z.strictObject({ clusterId: id }),
    role: 'viewer',
    findCluster: async (_db, input) => input.clusterId,
    access: 'person',
    async read(ctx): Promise<Habits> {
      const [stores, bills, last] = await ctx.db.batch([
        ctx.db
          .prepare(
            `SELECT h.id, h.store, h.category, h.property_id AS propertyId, n.name, h.is_on AS isOn,
                    (SELECT max(a.created_at) FROM activity_log a JOIN expenses e ON e.id = a.target_id
                     WHERE a.cluster_id = h.cluster_id AND a.operation = '${FILE_RECEIPT}'
                       AND lower(trim(e.vendor)) = lower(h.store)) AS lastAt
             FROM habits h LEFT JOIN expense_names n ON n.id = h.name_id
             WHERE h.cluster_id = ? AND h.store IS NOT NULL
             ORDER BY h.store COLLATE NOCASE`,
          )
          .bind(ctx.clusterId),
        ctx.db
          .prepare(
            `SELECT id, title, property_id AS propertyId, due_on AS dueOn FROM bills
             WHERE cluster_id = ? AND pays_itself = 1 AND expense_id IS NULL ORDER BY due_on, title`,
          )
          .bind(ctx.clusterId),
        ctx.db
          .prepare(
            `SELECT CASE WHEN house_rule = ?2 THEN 'freeze' WHEN house_rule = ?3 THEN 'visits'
                         WHEN operation = 'remind_signer' THEN 'signing' WHEN agent_name = ?4 THEN 'bills'
                         WHEN operation = 'send_message' THEN 'reminders' END AS what,
                    max(created_at) AS at
             FROM activity_log WHERE cluster_id = ?1 AND agent_name IN (?4, ?5)
             GROUP BY what HAVING what IS NOT NULL`,
          )
          .bind(ctx.clusterId, FREEZE_RULE_WORDS, VISIT_RULE_WORDS, AUTOPAY_NAME, YPUF_NAME),
      ]);
      return {
        stores: ((stores?.results ?? []) as unknown as HabitRow[]).map(({ isOn, ...habit }) => ({
          ...habit,
          isOn: isOn === 1,
        })),
        bills: (bills?.results ?? []) as unknown as Habits['bills'],
        last: Object.fromEntries(
          ((last?.results ?? []) as { what: string; at: string }[]).map(({ what, at }) => [what, at]),
        ),
      };
    },
  }),

  clusterChange({
    name: 'set_store_habit',
    description: 'Turn filing receipts from one store by itself on or off.',
    input: z.strictObject({ clusterId: id, habitId: id, isOn: z.boolean() }),
    role: 'manager',
    findCluster: async (_db, input) => input.clusterId,
    access: 'person',
    async change(ctx, { clusterId, habitId, isOn }) {
      const habit = await ctx.db
        .prepare('SELECT store, category FROM habits WHERE id = ? AND cluster_id = ? AND store IS NOT NULL')
        .bind(habitId, clusterId)
        .first<{ store: string; category: CategoryId }>();
      if (!habit) throw notFound('store');
      const { store, category } = habit;
      if (isOn && NEVER_BY_ITSELF.includes(category)) {
        throw new AppError('invalid_input', 'Look at these yourself. They count for years, or not at all.');
      }
      return {
        statements: [
          ctx.db
            .prepare('UPDATE habits SET is_on = ?, updated_at = ? WHERE id = ? AND cluster_id = ?')
            .bind(Number(isOn), ctx.now.toISOString(), habitId, clusterId),
        ],
        refused: notFound('store'),
        summary: `Turn ${isOn ? 'on' : 'off'} filing receipts from ${store}`,
        targetId: habitId,
        result: { isOn },
      };
    },
  }),

  clusterChange({
    name: 'take_back_bill',
    description:
      'Take back the payment of a bill that wrote itself down, such as when the bank sent it back. From then on, the bill and the ones after it wait for the owner. Its receipts go back to the mailbox.',
    input: z.strictObject({ billId: id }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'bills', input.billId),
    access: 'person',
    async change(ctx, { billId }) {
      const title = await ctx.db
        .prepare('SELECT title FROM bills WHERE id = ? AND expense_id IS NOT NULL')
        .bind(billId)
        .first<string>('title');
      if (title === null) throw new AppError('conflict', 'This bill isn’t paid any more.');
      const payment = `SELECT e.id FROM expenses e JOIN expenses paid ON paid.id = (SELECT expense_id FROM bills WHERE id = ?1)
                       WHERE e.cluster_id = ?2 AND (e.id = paid.id OR e.payment_id = paid.payment_id)`;
      return {
        statements: [
          ctx.db
            .prepare(
              `WITH RECURSIVE line (id) AS (
                 SELECT ?1 UNION SELECT b.id FROM bills b JOIN line ON b.previous_id = line.id)
               UPDATE bills SET pays_itself = 0, updated_at = ?3
               WHERE cluster_id = ?2 AND id IN (SELECT id FROM line) AND (id = ?1 OR expense_id IS NULL)
                 AND EXISTS (SELECT 1 FROM bills WHERE id = ?1 AND expense_id IS NOT NULL)`,
            )
            .bind(billId, ctx.clusterId, ctx.now.toISOString()),
          ctx.db
            .prepare(
              `UPDATE files SET expense_id = NULL WHERE cluster_id = ?2 AND expense_id IN (${payment})`,
            )
            .bind(billId, ctx.clusterId),
          ctx.db
            .prepare(`DELETE FROM expenses WHERE cluster_id = ?2 AND id IN (${payment})`)
            .bind(billId, ctx.clusterId),
        ],
        refused: new AppError('conflict', 'This bill isn’t paid any more.'),
        summary: `Take back the payment of ${title}`,
        targetId: billId,
        result: { billId },
      };
    },
  }),
];
