import { z } from 'zod';
import { type BillChange, type BillComparison, priceChange } from '../../shared/bill-changes.ts';
import { type EveryMonths, nextDue, TAX_BILL_TITLE } from '../../shared/bills.ts';
import type { CategoryId } from '../../shared/categories.ts';
import { monthsAfter } from '../../shared/dates.ts';
import { fromCents } from '../../shared/money.ts';
import type { ClusterContext } from '../context.ts';
import { clusterRead } from '../operation.ts';
import { id } from './fields.ts';

interface BillInSeries {
  id: string;
  previousId: string | null;
  propertyId: string | null;
  title: string;
  category: CategoryId;
  everyMonths: EveryMonths | null;
  dueOn: string;
  dueDay: number;
  amountCents: number | null;
  estimateCents: number | null;
  vendor: string | null;
  /** The whole payment, however many parts it has in the books. Null while the bill is open. */
  paidCents: number | null;
}

/** An expense that no bill is behind. */
interface PaidWithoutBill {
  id: string;
  propertyId: string | null;
  category: CategoryId;
  vendor: string | null;
  spentOn: string;
  cents: number;
}

/** A property tax bill is added each fall by itself, so nothing links it to the one before. */
const isYearlyTax = ({ title, category, everyMonths }: BillInSeries): boolean =>
  title === TAX_BILL_TITLE && category === 'taxes' && everyMonths === null;

/** Bills that follow each other, oldest first. */
function inSeries(bills: BillInSeries[]): BillInSeries[][] {
  const byId = new Map(bills.map((bill) => [bill.id, bill]));
  const hasNext = new Set(bills.map(({ previousId }) => previousId));
  const [taxes, others] = [bills.filter(isYearlyTax), bills.filter((bill) => !isYearlyTax(bill))];
  const chains = others
    .filter(({ id: billId }) => !hasNext.has(billId))
    .map((newest) => {
      const chain = [newest];
      for (let bill = byId.get(newest.previousId ?? ''); bill; bill = byId.get(bill.previousId ?? '')) {
        chain.unshift(bill);
      }
      return chain;
    });
  return [...chains, ...Map.groupBy(taxes, ({ propertyId }) => propertyId).values()];
}

/** What a bill cost, or what it says. The next bill starts out with the amount of the last one, which says nothing yet. */
function costOf(bill: BillInSeries, before: BillInSeries | undefined): number | null {
  if (bill.paidCents !== null) return bill.paidCents;
  const isOnlyCopied = before?.paidCents != null && bill.amountCents === before.amountCents;
  return isOnlyCopied ? null : bill.amountCents;
}

const YEARLY = 12;
/** Last year's could have been paid early or late. */
const MONTHS_OFF = 2;

const sameName = (one: string | null, other: string | null): boolean =>
  one !== null && one.trim().toLowerCase() === other?.trim().toLowerCase();

const isYearly = (bill: BillInSeries): boolean => isYearlyTax(bill) || bill.everyMonths === YEARLY;

/** The one that has the same name, or else the only one there is. */
function onlyOne<Item>(possible: Item[], hasSameName: (item: Item) => boolean): Item | undefined {
  const same = possible.filter(hasSameName);
  const [only, ...others] = same.length > 0 ? same : possible;
  return others.length === 0 ? only : undefined;
}

/** What a yearly bill cost the year before ypuf had it as a bill. Undefined when it could be more than one thing. */
function yearBefore(first: BillInSeries, books: PaidWithoutBill[]): PaidWithoutBill | undefined {
  const from = monthsAfter(first.dueOn, -YEARLY - MONTHS_OFF);
  const to = monthsAfter(first.dueOn, -YEARLY + MONTHS_OFF);
  const possible = books.filter(
    ({ propertyId, category, spentOn, vendor }) =>
      propertyId === first.propertyId &&
      category === first.category &&
      spentOn >= from &&
      spentOn <= to &&
      (vendor === null || first.vendor === null || sameName(vendor, first.vendor)),
  );
  return onlyOne(possible, ({ vendor }) => sameName(vendor, first.vendor));
}

/** By the id of the first bill of a series. An expense that fits two of them equally well says nothing about either. */
function yearsBefore(allSeries: BillInSeries[][], books: PaidWithoutBill[]): Map<string, PaidWithoutBill> {
  const found = allSeries.flatMap(([first]) => {
    const expense = first && isYearly(first) ? yearBefore(first, books) : undefined;
    return first && expense ? [{ first, expense }] : [];
  });
  return new Map(
    [...Map.groupBy(found, ({ expense }) => expense.id).values()].flatMap((claims) => {
      const claim = onlyOne(claims, ({ first, expense }) => sameName(first.vendor, expense.vendor));
      return claim ? [[claim.first.id, claim.expense]] : [];
    }),
  );
}

function changeIn(
  series: BillInSeries[],
  earlier: ReadonlyMap<string, PaidWithoutBill>,
  since: string,
): (BillChange & { perYearCents: number }) | null {
  const newest = series.at(-1);
  if (!newest) return null;
  const everyMonths = isYearlyTax(newest) ? YEARLY : newest.everyMonths;
  if (everyMonths === null) return null;
  // A bill that comes twice as often at half the price costs the same.
  const start = series.findLastIndex((bill) => bill.everyMonths !== newest.everyMonths) + 1;
  const known = series.slice(start).flatMap((bill, i, same) => {
    const cents = costOf(bill, same[i - 1]);
    return cents === null ? [] : [{ dueOn: bill.dueOn, cents }];
  });
  const inBooks = earlier.get(series[start]?.id ?? '');
  const change = priceChange(
    inBooks ? [{ dueOn: inBooks.spentOn, cents: inBooks.cents }, ...known] : known,
    everyMonths,
  );
  if (!change || change.changedOn < since) return null;
  return {
    billId: newest.id,
    propertyId: newest.propertyId,
    title: newest.title,
    everyMonths,
    before: fromCents(change.beforeCents),
    now: fromCents(change.nowCents),
    changedOn: change.changedOn,
    perYear: fromCents(change.perYearCents),
    perYearCents: change.perYearCents,
  };
}

/** How often the open bill of a series is due before `until`, itself included. */
function timesDue({ dueOn, everyMonths, dueDay }: BillInSeries, until: string): number {
  let times = 0;
  for (let due = dueOn; due < until; due = nextDue(due, everyMonths, dueDay)) {
    times += 1;
    if (everyMonths === null) break;
  }
  return times;
}

function lookAhead(allSeries: BillInSeries[][], today: string): BillComparison['ahead'] {
  const until = monthsAfter(today, 12);
  const totals = new Map<string | null, number>();
  const unknown: BillComparison['ahead']['unknown'] = [];
  for (const series of allSeries) {
    const lastTime = series.findLast(({ paidCents }) => paidCents !== null)?.paidCents ?? null;
    for (const [i, bill] of series.entries()) {
      if (bill.paidCents !== null) continue;
      // One that was left open is owed once. The ones after it are on the list by themselves.
      const times = i === series.length - 1 ? timesDue(bill, until) : 1;
      if (times === 0) continue;
      const { propertyId, title } = bill;
      const cents = costOf(bill, series[i - 1]) ?? bill.estimateCents ?? lastTime ?? bill.amountCents;
      if (cents === null) unknown.push({ propertyId, title });
      else totals.set(propertyId, (totals.get(propertyId) ?? 0) + cents * times);
    }
  }
  return {
    total: fromCents([...totals.values()].reduce((sum, cents) => sum + cents, 0)),
    properties: [...totals]
      .sort(([, a], [, b]) => b - a)
      .map(([propertyId, cents]) => ({ propertyId, total: fromCents(cents) })),
    unknown,
  };
}

/** For one property, or for all of a cluster. */
export async function compareBills(
  ctx: ClusterContext,
  propertyId: string | null,
  today: string,
): Promise<BillComparison> {
  const [bills, books] = await ctx.db.batch([
    ctx.db
      .prepare(
        `SELECT b.id, b.previous_id AS previousId, b.property_id AS propertyId, b.title, b.category,
              b.every_months AS everyMonths, b.due_on AS dueOn, b.due_day AS dueDay, b.amount_cents AS amountCents,
              b.estimate_cents AS estimateCents, b.vendor,
              COALESCE((SELECT sum(amount_cents) FROM expenses WHERE payment_id = e.payment_id), e.amount_cents)
                AS paidCents
       FROM bills b LEFT JOIN expenses e ON e.id = b.expense_id
       WHERE b.cluster_id = ?1 AND (?2 IS NULL OR b.property_id = ?2) ORDER BY b.due_on, b.rowid`,
      )
      .bind(ctx.clusterId, propertyId),
    ctx.db
      .prepare(
        `SELECT id, property_id AS propertyId, category, vendor, spent_on AS spentOn, amount_cents AS cents
       FROM expenses e WHERE cluster_id = ?1 AND (?2 IS NULL OR property_id = ?2) AND payment_id IS NULL
         AND spent_on >= ?3 AND NOT EXISTS (SELECT 1 FROM bills WHERE expense_id = e.id)`,
      )
      .bind(ctx.clusterId, propertyId, monthsAfter(today, -2 * YEARLY - MONTHS_OFF)),
  ]);
  const allSeries = inSeries((bills?.results ?? []) as BillInSeries[]);
  const inBooks = (books?.results ?? []) as PaidWithoutBill[];
  const since = monthsAfter(today, -YEARLY);
  const earlier = yearsBefore(allSeries, inBooks);
  const changes = allSeries.flatMap((series) => changeIn(series, earlier, since) ?? []);
  return {
    changes: changes
      .toSorted((a, b) => b.perYearCents - a.perYearCents)
      .map(({ perYearCents: _, ...change }) => change),
    ahead: lookAhead(allSeries, today),
  };
}

export const compareBillsOperation = clusterRead({
  name: 'compare_bills',
  description:
    'What repeating bills cost now next to what they cost before. It goes by what was really paid, for insurance, property tax, HOA dues, and loan payments. Only changes from the last 12 months, and none for bills that differ every time, such as water. Also what every bill on the list adds up to over the next 12 months, by property. Good before a rent increase or an insurance renewal.',
  input: z.strictObject({ clusterId: id, propertyId: id.optional() }),
  role: 'viewer',
  findCluster: async (_db, input) => input.clusterId,
  read: (ctx, { propertyId }) => compareBills(ctx, propertyId ?? null, ctx.now.toISOString().slice(0, 10)),
});
