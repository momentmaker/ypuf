import type { CategoryId } from './categories.ts';
import { daysBetween } from './dates.ts';

/*
 * Weighing who a payment is from before how much it is comes from OpenProperty (MIT). See NOTICE.md.
 * Amounts move with partial payments and late fees. The name a bank shows for a payer rarely changes.
 */

export interface BankLine {
  postedOn: string;
  description: string;
  /** Positive when money came in. */
  cents: number;
}

export interface RentingLease {
  id: string;
  tenants: string[];
  rentCents: number;
  balanceCents: number;
  /** Bank descriptions of earlier payments on this lease. */
  paidAs: string[];
}

interface OpenBill {
  id: string;
  cents: number | null;
  dueOn: string;
}

interface BookedExpense {
  id: string;
  spentOn: string;
  cents: number;
}

/** What the owner did with an earlier line. */
interface PastExpense {
  description: string;
  propertyId: string | null;
  category: CategoryId;
  name: string | null;
  vendor: string | null;
}

export interface Books {
  leases: RentingLease[];
  bills: OpenBill[];
  /** Expenses that no bank line belongs to yet. */
  expenses: BookedExpense[];
  past: PastExpense[];
}

export type Suggestion = { isSure: boolean } & (
  | { as: 'rent'; leaseId: string }
  | { as: 'bill'; billId: string }
  | { as: 'booked'; expenseId: string }
  | {
      as: 'expense';
      propertyId: string | null;
      category: CategoryId;
      /** The owner's own word for it. */
      name: string | null;
      vendor: string | null;
    }
);

/** Words that banks put around the name of the other side. */
const FILLER = new Set(
  `ach app autopay bank bill card cash cashapp checkcard co conf confirmation credit debit deposit des direct dbt ext
   external from id inc indn llc mobile online on payment paypal pmt pos ppd purchase recurring ref reference sent
   sq the to tst transfer trn venmo visa web withdrawal xfer zelle`
    .split(/\s+/)
    .concat('jan feb mar apr may jun jul aug sep sept oct nov dec'.split(' ')),
);

const words = (text: string): string[] =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 1 && !/\d/.test(word));

/** The other side of a payment, without dates, numbers, and what the bank adds. */
export function otherSide(description: string): string {
  return words(description)
    .filter((word) => !FILLER.has(word))
    .slice(0, 4)
    .join(' ');
}

const BOOKED_WITHIN_DAYS = 6;
const BILL_WITHIN_DAYS = 45;

const nearest = <T>(items: T[], day: (item: T) => string, to: string): T | undefined =>
  items.toSorted((a, b) => Math.abs(daysBetween(day(a), to)) - Math.abs(daysBetween(day(b), to)))[0];

function suggestRent(line: BankLine, leases: RentingLease[]): Suggestion | null {
  const said = new Set(words(line.description));
  const payer = otherSide(line.description);
  const weighed = leases.map((lease) => {
    const names = lease.tenants.map(words);
    const isKnown = payer !== '' && lease.paidAs.some((past) => otherSide(past) === payer);
    const isNamed = names.some((name) => name.length > 1 && name.every((word) => said.has(word)));
    const isFamily = names.some((name) => said.has(name.at(-1) ?? ''));
    const isExact = line.cents === lease.balanceCents || line.cents === lease.rentCents;
    const who = isKnown || isNamed ? 4 : isFamily ? 2 : 0;
    return { lease, who, isExact, weight: who + Number(isExact) };
  });
  const [best, second] = weighed.filter(({ weight }) => weight > 0).toSorted((a, b) => b.weight - a.weight);
  if (!best || best.weight === second?.weight) return null;
  return { as: 'rent', leaseId: best.lease.id, isSure: best.who >= 4 || (best.who > 0 && best.isExact) };
}

function suggestCost(line: BankLine, { bills, expenses, past }: Books): Suggestion | null {
  const cents = -line.cents;
  const booked = nearest(
    expenses.filter(
      (expense) =>
        expense.cents === cents &&
        Math.abs(daysBetween(expense.spentOn, line.postedOn)) <= BOOKED_WITHIN_DAYS,
    ),
    ({ spentOn }) => spentOn,
    line.postedOn,
  );
  if (booked) return { as: 'booked', expenseId: booked.id, isSure: true };

  const bill = nearest(
    bills.filter(
      ({ cents: due, dueOn }) =>
        due === cents && Math.abs(daysBetween(dueOn, line.postedOn)) <= BILL_WITHIN_DAYS,
    ),
    ({ dueOn }) => dueOn,
    line.postedOn,
  );
  if (bill) return { as: 'bill', billId: bill.id, isSure: true };

  const seller = otherSide(line.description);
  const before =
    seller === '' ? undefined : past.find(({ description }) => otherSide(description) === seller);
  if (!before) return null;
  const { propertyId, category, name, vendor } = before;
  return { as: 'expense', propertyId, category, name, vendor, isSure: false };
}

/** What a line on a bank statement most likely is. Null when it takes a person to say. */
export function suggest(line: BankLine, books: Books): Suggestion | null {
  return line.cents > 0 ? suggestRent(line, books.leases) : suggestCost(line, books);
}

/** Goes line by line, so that one bill or expense is never the answer to two payments. */
export function suggestAll(lines: BankLine[], books: Books): (Suggestion | null)[] {
  let { bills, expenses } = books;
  return lines.map((line) => {
    const suggestion = suggest(line, { ...books, bills, expenses });
    if (suggestion?.as === 'bill') bills = bills.filter(({ id }) => id !== suggestion.billId);
    if (suggestion?.as === 'booked') expenses = expenses.filter(({ id }) => id !== suggestion.expenseId);
    return suggestion;
  });
}
