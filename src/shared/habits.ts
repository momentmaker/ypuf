import { homeAt } from './address.ts';
import type { EveryMonths } from './bills.ts';
import type { CategoryId } from './categories.ts';
import { daysBetween, monthsAfter } from './dates.ts';
import { MOST_REMINDER_DAYS } from './house-rules.ts';
import { toCents } from './money.ts';
import type { ReceiptRead } from './receipt-reading.ts';

/** These count for years, or not at all, so a person looks at every one. */
export const NEVER_BY_ITSELF: readonly CategoryId[] = ['improvement', 'principal'];

/** After this many times the same way, ypuf offers to take over. */
export const TIMES_THE_SAME = 3;
/** Paid this close to its due date, a bill counts as paid on its day. */
export const NEAR_DAYS = 2;

/** What ypuf offers to do from now on. */
export type Offer =
  | { kind: 'bill'; everyMonths: EveryMonths }
  | { kind: 'reminders'; days: number }
  | { kind: 'store'; category: CategoryId; name: string | null };

/** How the owner filed receipts from a store, each time. */
export interface FiledBefore {
  store: string;
  category: CategoryId;
  propertyId: string;
  /** The most that one of them came to. */
  largest: string;
  /** Every rental that a receipt could be for. */
  homes: readonly { id: string; street: string; city: string; zip: string }[];
}

/** A bigger one than this many times the largest so far may be something else. */
const MOST_TIMES_THE_LARGEST = 2;

const isSameStore = (one: string, other: string): boolean =>
  one.trim().toLowerCase() === other.trim().toLowerCase();

/** Whether a receipt can go in the books without anybody looking. Any doubt, and it waits in the mailbox. */
export function fitsHabit(read: ReceiptRead, before: FiledBefore): boolean {
  const { problem, vendor, spentOn, amount, category, street, zip, unsure } = read;
  if (NEVER_BY_ITSELF.includes(before.category)) return false;
  if (problem !== null || vendor === null || spentOn === null || amount === null) return false;
  if (unsure.length > 0 || !isSameStore(vendor, before.store)) return false;
  if (category !== null && category !== before.category) return false;
  const cents = toCents(amount);
  if (cents <= 0 || cents > MOST_TIMES_THE_LARGEST * toCents(before.largest)) return false;
  return street === null || homeAt({ street, zip }, before.homes)?.id === before.propertyId;
}

/** `dueDay` is the day of the month that rent is due. */
export interface SentReminder {
  sentOn: string;
  dueDay: number;
}

function daysLate({ sentOn, dueDay }: SentReminder): number {
  const dueThisMonth = monthsAfter(`${sentOn.slice(0, 7)}-01`, 0, dueDay);
  const due = dueThisMonth > sentOn ? monthsAfter(dueThisMonth, -1, dueDay) : dueThisMonth;
  return daysBetween(due, sentOn);
}

/** How many days late rent is when the owner usually writes. The middle one, so that a slow month doesn't count. */
export function usualWait(reminders: readonly SentReminder[]): number {
  const days = reminders.map(daysLate).toSorted((a, b) => a - b);
  const middle = days[Math.floor(days.length / 2)] ?? 1;
  return Math.min(MOST_REMINDER_DAYS, Math.max(1, middle));
}
