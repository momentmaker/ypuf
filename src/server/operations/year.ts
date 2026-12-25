import { z } from 'zod';
import { localDate } from '../../shared/format.ts';
import { fromCents } from '../../shared/money.ts';
import { HOME_TIME_ZONE } from '../../shared/report.ts';
import { HANDLED_KINDS, type HandledKind, type YearInReview, yearToShow } from '../../shared/year.ts';
import { type AccountContext, NOT_AGENTS } from '../context.ts';
import { accountRead } from '../operation.ts';
import { date, year } from './fields.ts';
import { MINE } from './needs.ts';

/** How each kind of thing is counted. ?1 is the person, and ?2 is the year as text. */
const COUNTS: Record<HandledKind, string> = {
  payment: `count(*) FROM rent_entries
            WHERE cluster_id IN (${MINE}) AND kind = 'payment' AND substr(happened_on, 1, 4) = ?2`,
  bill: `count(*) FROM bills b JOIN expenses e ON e.id = b.expense_id
         WHERE b.cluster_id IN (${MINE}) AND substr(e.spent_on, 1, 4) = ?2`,
  expense: `count(DISTINCT COALESCE(e.payment_id, e.id)) FROM expenses e
            WHERE e.cluster_id IN (${MINE}) AND substr(e.spent_on, 1, 4) = ?2
              AND NOT EXISTS (SELECT 1 FROM bills b JOIN expenses paid ON paid.id = b.expense_id
                              WHERE COALESCE(paid.payment_id, paid.id) = COALESCE(e.payment_id, e.id))
              AND NOT EXISTS (SELECT 1 FROM repairs r JOIN expenses paid ON paid.id = r.expense_id
                              WHERE COALESCE(paid.payment_id, paid.id) = COALESCE(e.payment_id, e.id))`,
  repair: `count(*) FROM repairs WHERE cluster_id IN (${MINE}) AND substr(done_on, 1, 4) = ?2`,
  message: `count(*) FROM messages WHERE cluster_id IN (${MINE}) AND substr(sent_at, 1, 4) = ?2`,
  lease: `count(*) FROM leases WHERE cluster_id IN (${MINE}) AND substr(starts_on, 1, 4) = ?2`,
  deposit: `count(*) FROM leases WHERE cluster_id IN (${MINE}) AND substr(deposit_settled_on, 1, 4) = ?2`,
  protest: `count(*) FROM protests WHERE cluster_id IN (${MINE}) AND substr(filed_on, 1, 4) = ?2`,
};

interface Totals {
  cents: number;
  agentCount: number;
  firstYear: string | null;
}

async function readTotals({ db, actor }: AccountContext, asked: string): Promise<Totals> {
  const row = await db
    .prepare(
      `SELECT
         (SELECT COALESCE(sum(amount_cents), 0) FROM rent_entries
          WHERE cluster_id IN (${MINE}) AND kind = 'payment' AND substr(happened_on, 1, 4) = ?2) AS cents,
         (SELECT count(*) FROM activity_log
          WHERE cluster_id IN (${MINE}) AND agent_name IS NOT NULL AND substr(created_at, 1, 4) = ?2
            AND agent_name NOT IN (SELECT value FROM json_each(?3))) AS agentCount,
         (SELECT min(day) FROM (
            SELECT min(happened_on) AS day FROM rent_entries WHERE cluster_id IN (${MINE})
            UNION ALL SELECT min(spent_on) FROM expenses WHERE cluster_id IN (${MINE}))) AS firstYear`,
    )
    .bind(actor.userId, asked, JSON.stringify(NOT_AGENTS))
    .first<Totals>();
  if (!row) throw new Error('A query without a FROM always has a row');
  return row;
}

async function countHandled({ db, actor }: AccountContext, asked: string): Promise<YearInReview['handled']> {
  const counts = HANDLED_KINDS.map((kind) => `(SELECT ${COUNTS[kind]}) AS ${kind}`);
  const row = await db
    .prepare(`SELECT ${counts.join(', ')}`)
    .bind(actor.userId, asked)
    .first<Record<HandledKind, number>>();
  return HANDLED_KINDS.map((kind) => ({ kind, count: row?.[kind] ?? 0 }))
    .filter(({ count }) => count > 0)
    .toSorted((a, b) => b.count - a.count);
}

export const yearOperation = accountRead({
  name: 'get_year',
  description:
    'A whole year of all the rentals in a few numbers. It has how many rent payments, bills, expenses, repairs, and messages were taken care of, the rent that came in, and how often an AI helped. Good for "how did my year go?". The page at /year draws it as a picture without addresses that the owner can share.',
  input: z.strictObject({
    year: year.optional().describe('Leave out for this year, or for last year in January and February.'),
    today: date.optional().describe("The person's own date. Leave out for the date in Texas."),
  }),
  async read(ctx, { year: asked, today }): Promise<YearInReview> {
    const shown = asked ?? yearToShow(today ?? localDate(ctx.now, HOME_TIME_ZONE));
    const [handled, { cents, agentCount, firstYear }] = await Promise.all([
      countHandled(ctx, String(shown)),
      readTotals(ctx, String(shown)),
    ]);
    return {
      year: shown,
      handled,
      total: handled.reduce((sum, { count }) => sum + count, 0),
      rent: fromCents(cents),
      agentCount,
      firstYear: firstYear === null ? null : Number(firstYear.slice(0, 4)),
    };
  },
});
