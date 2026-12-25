import { daysAfter, daysBetween } from './dates.ts';

export const USUALLY_THERE = ['property_tax', 'insurance'] as const;

/** A big cost that every rental has at some point in a year. */
export type UsualCost = (typeof USUALLY_THERE)[number];

/** What one rental brought in and what it cost, by when the money moved. */
export interface PropertyEarnings {
  propertyId: string;
  /** What tenants paid, and what was kept from deposits. */
  rent: string;
  /** Everything but the loan and what was bought to last. */
  costs: string;
  /** Whole loan payments: interest, principal, and escrow. */
  loan: string;
  /** Bought to last, such as a new roof. */
  improvements: string;
  /** What is left of the rent. Negative when it cost more than it brought in. */
  left: string;
  perMonth: string;
  /** The same without improvements. Null when there were none. */
  perMonthWithoutImprovements: string | null;
  /** What was bought to last, when it was one thing. */
  onlyImprovement: string | null;
  /** How much less is owed on the loan. */
  loanPaidDown: string;
  /** How many months the numbers are about. */
  months: number;
  /** Days nobody lived there, between or after leases. */
  emptyDays: number;
  /** About what the rent for those days would have been. */
  emptyRent: string;
  /** Not in the books for these months. */
  missing: UsualCost[];
}

export interface Earnings {
  year: number;
  /** Null when no rental has any money in this year. */
  all: { left: string; perMonth: string } | null;
  /** The most first. */
  properties: PropertyEarnings[];
  /** What was spent for all of them, such as software. Taken off `all`, and off no single rental. */
  shared: string;
}

interface Months {
  year: number;
  today: string;
  /** The first day there is anything about the rental. */
  since: string | null;
}

/** From January, or from when the rental starts in the books, to December, or to this month. */
export function monthsCounted({ year, today, since }: Months): { from: string; months: number } | null {
  const thisYear = Number(today.slice(0, 4));
  if (year > thisYear || since === null || Number(since.slice(0, 4)) > year) return null;
  const first = Number(since.slice(0, 4)) === year ? Number(since.slice(5, 7)) : 1;
  const last = year === thisYear ? Number(today.slice(5, 7)) : 12;
  if (first > last) return null;
  return { from: `${year}-${String(first).padStart(2, '0')}-01`, months: last - first + 1 };
}

export interface Stay {
  /** The unit, or null for the whole place. */
  unitId: string | null;
  startsOn: string;
  /** The last day they lived there. Null while they do. */
  lastDay: string | null;
  rentCents: number;
}

const DAYS_IN_A_MONTH = 30.4;

/** Days without a tenant from `from` through `to`. Before the first lease, nobody knows whether it was empty. */
export function emptyTime(stays: Stay[], from: string, to: string): { days: number; cents: number } {
  let days = 0;
  let cents = 0;
  for (const place of Map.groupBy(stays, ({ unitId }) => unitId).values()) {
    const [first, ...later] = place.toSorted((a, b) => a.startsOn.localeCompare(b.startsOn));
    if (!first) continue;
    let before = first;
    let lastDay = first.lastDay;
    for (const stay of [...later, null]) {
      if (lastDay === null) break;
      const start = daysAfter(lastDay, 1);
      const end = stay === null ? to : daysAfter(stay.startsOn, -1);
      const [emptyFrom, emptyTo] = [start > from ? start : from, end < to ? end : to];
      const empty = Math.max(0, daysBetween(emptyFrom, emptyTo) + 1);
      days += empty;
      cents += Math.round((empty / DAYS_IN_A_MONTH) * before.rentCents);
      if (stay === null) break;
      if (stay.lastDay === null || stay.lastDay > lastDay) lastDay = stay.lastDay;
      before = stay;
    }
  }
  return { days, cents };
}
