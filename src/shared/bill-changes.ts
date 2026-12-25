import type { EveryMonths } from './bills.ts';

/** A repeating bill whose price changed in the last year. */
export interface BillChange {
  /** The newest one. */
  billId: string;
  /** Null when it is for every property. */
  propertyId: string | null;
  title: string;
  everyMonths: EveryMonths;
  before: string;
  now: string;
  /** When the first one with the new price was due. */
  changedOn: string;
  /** Negative when it costs less. */
  perYear: string;
}

export interface BillsAhead {
  total: string;
  /** Most expensive first. Null is for every property. */
  properties: { propertyId: string | null; total: string }[];
  /** Bills that nobody has put an amount on, and so aren't in the totals. */
  unknown: { propertyId: string | null; title: string }[];
}

export interface BillComparison {
  /** What costs the most more comes first. */
  changes: BillChange[];
  /** Every bill on the list, as often as it comes in the next 12 months. */
  ahead: BillsAhead;
}

interface Payment {
  dueOn: string;
  cents: number;
}

/**
 * How many payments in a row have to be the same before a different one is news. A water bill is never the same twice,
 * and nobody wants to hear about it each month.
 */
const STEADY: Record<EveryMonths, number> = { 1: 3, 3: 2, 6: 1, 12: 1 };

const MONTHS_IN_YEAR = 12;
const LEAST_CENTS = 100;
const LEAST_SHARE = 0.01;

/** Oldest first. Null when the price is what it always was, or was never steady. */
export function priceChange(
  payments: readonly Payment[],
  everyMonths: EveryMonths,
): { beforeCents: number; nowCents: number; changedOn: string; perYearCents: number } | null {
  const newest = payments.at(-1);
  if (!newest) return null;
  const last = payments.findLastIndex(({ cents }) => cents !== newest.cents);
  const old = payments[last];
  const first = payments[last + 1];
  if (!old || !first) return null;
  const steady = payments.slice(Math.max(0, last + 1 - STEADY[everyMonths]), last + 1);
  if (steady.length < STEADY[everyMonths] || steady.some(({ cents }) => cents !== old.cents)) return null;
  const difference = newest.cents - old.cents;
  if (Math.abs(difference) < Math.max(LEAST_CENTS, old.cents * LEAST_SHARE)) return null;
  return {
    beforeCents: old.cents,
    nowCents: newest.cents,
    changedOn: first.dueOn,
    perYearCents: (difference * MONTHS_IN_YEAR) / everyMonths,
  };
}
