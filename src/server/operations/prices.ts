import { z } from 'zod';
import { fromCents } from '../../shared/money.ts';
import { FEWEST_LANDLORDS, JOB_IDS, judge, type PriceAnswer, type PriceRange } from '../../shared/repairs.ts';
import type { AccountContext } from '../context.ts';
import { AppError } from '../errors.ts';
import { accountChange, accountRead } from '../operation.ts';
import { positivePrice } from './fields.ts';

const MONTHS_BACK = 24;
const MOST_PRICES = 5000;

function firstOfMonth(now: Date, monthsAgo: number): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsAgo, 1))
    .toISOString()
    .slice(0, 10);
}

/** Between two of the sorted values when the position falls between them. */
function atPortion(sorted: number[], portion: number): number {
  const position = (sorted.length - 1) * portion;
  const below = sorted[Math.floor(position)] ?? 0;
  const above = sorted[Math.ceil(position)] ?? below;
  return below + (above - below) * (position % 1);
}

const median = (values: number[]) =>
  atPortion(
    values.toSorted((a, b) => a - b),
    0.5,
  );

/** Coarse enough that a number never matches a bill someone could recognize. */
function rounded(cents: number): string {
  const step = cents < 200_00 ? 5_00 : cents < 1000_00 ? 25_00 : 50_00;
  return fromCents(Math.max(step, Math.round(cents / step) * step));
}

interface PaidRow {
  landlord: string;
  cents: number;
}

/**
 * What other landlords paid. Nobody can tell who, because:
 * - it takes at least FEWEST_LANDLORDS others who agreed to share, and each of them counts once;
 * - a job counts from the month after it was done, so a new number can't be tied to a day;
 * - only three rounded amounts come out, never the cheapest, the dearest, how many there were, or an id.
 */
async function rangeFor(ctx: AccountContext, job: string, area: string): Promise<PriceRange | null> {
  const { results } = await ctx.db
    .prepare(
      `SELECT p.account_id AS landlord, e.amount_cents AS cents
       FROM repairs r JOIN expenses e ON e.id = r.expense_id JOIN properties p ON p.id = r.property_id
       JOIN price_sharers s ON s.user_id = p.account_id
       WHERE r.job = ?1 AND substr(p.zip, 1, 3) = ?2 AND r.done_on >= ?3 AND r.done_on < ?4
         AND p.account_id <> ?5 AND e.amount_cents > 0
       ORDER BY r.done_on DESC LIMIT ${MOST_PRICES}`,
    )
    .bind(job, area, firstOfMonth(ctx.now, MONTHS_BACK), firstOfMonth(ctx.now, 0), ctx.actor.userId)
    .all<PaidRow>();
  const byLandlord = Map.groupBy(results, ({ landlord }) => landlord);
  if (byLandlord.size < FEWEST_LANDLORDS) return null;
  const usual = [...byLandlord.values()]
    .map((rows) => median(rows.map(({ cents }) => cents)))
    .toSorted((a, b) => a - b);
  return {
    low: rounded(atPortion(usual, 0.25)),
    typical: rounded(atPortion(usual, 0.5)),
    high: rounded(atPortion(usual, 0.75)),
  };
}

export const priceOperations = [
  accountRead({
    name: 'look_up_price',
    description: `What landlords nearby paid for a kind of repair. It covers the last two years, from what they chose to share without their names. Give a quote to hear whether it is low, fair, or high. The range is null until at least ${FEWEST_LANDLORDS} landlords in the area shared one: then say that there isn't enough to go on yet, and don't guess.`,
    input: z.strictObject({
      job: z.enum(JOB_IDS),
      zip: z.string().regex(/^\d{5}(-\d{4})?$/, 'Use a ZIP code such as 78664'),
      quote: positivePrice.optional(),
    }),
    async read(ctx, { job, zip, quote }): Promise<PriceAnswer> {
      const area = zip.slice(0, 3);
      const range = await rangeFor(ctx, job, area);
      return { job, area, range, verdict: range && quote ? judge(quote, range) : null };
    },
  }),

  accountChange({
    name: 'set_price_sharing',
    description:
      'Start or stop sharing what repairs cost. Other landlords can then compare with what finished ones cost at the properties in this account.',
    input: z.strictObject({ isSharing: z.boolean() }),
    access: 'person',
    async change(ctx, { isSharing }) {
      const { userId } = ctx.actor;
      return {
        statements: [
          isSharing
            ? ctx.db
                .prepare(
                  'INSERT INTO price_sharers (user_id, created_at) VALUES (?, ?) ON CONFLICT DO NOTHING',
                )
                .bind(userId, ctx.now.toISOString())
            : ctx.db.prepare('DELETE FROM price_sharers WHERE user_id = ?').bind(userId),
        ],
        refused: new AppError(
          'conflict',
          isSharing ? 'You already share what repairs cost.' : 'You don’t share what repairs cost.',
        ),
        summary: isSharing ? 'Share what repairs cost, without names' : 'Stop sharing what repairs cost',
        targetId: userId,
        result: { isSharing },
      };
    },
  }),
];
