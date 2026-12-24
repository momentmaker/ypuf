import type { CategoryId } from '../shared/categories.ts';
import type { AssetKind } from '../shared/depreciation.ts';
import { readAmount } from '../shared/format.ts';
import { dollars, fromCents, toCents } from '../shared/money.ts';
import type { Expense } from '../shared/records.ts';
import { t } from '../shared/translate.ts';
import { type Draft, type Purpose, SHARED, toPropertyId, typedAmount } from './draft.ts';

/** One part of a payment as it is being typed. */
export interface TypedPart extends Purpose {
  key: string;
  propertyId: string;
  amount: string;
  description: string;
  inServiceOn: string;
  depreciatesAs: AssetKind | null;
}

export function emptyPart(propertyId: string): TypedPart {
  return {
    key: crypto.randomUUID(),
    name: '',
    category: '',
    isCategoryGuessed: true,
    propertyId,
    amount: '',
    description: '',
    inServiceOn: '',
    depreciatesAs: null,
  };
}

export function partOf(expense: Expense): TypedPart {
  return {
    key: expense.id,
    name: expense.name ?? '',
    category: expense.category,
    isCategoryGuessed: false,
    propertyId: expense.propertyId ?? SHARED,
    amount: expense.amount,
    description: expense.description ?? '',
    inServiceOn: expense.inServiceOn ?? '',
    depreciatesAs: expense.depreciatesAs,
  };
}

/** What was already typed becomes the first part. */
export function startSplit(draft: Draft): TypedPart[] {
  const { name, category, isCategoryGuessed, propertyId, description } = draft;
  return [
    { ...emptyPart(propertyId), name, category, isCategoryGuessed, description },
    emptyPart(propertyId),
  ];
}

/** These go into the books, so they're the same in every language. */
const MORTGAGE: [string, CategoryId][] = [
  ['Mortgage interest', 'mortgage_interest'],
  ['Loan principal', 'principal'],
  ['Property tax', 'taxes'],
  ['Insurance', 'insurance'],
];

export function mortgageParts(propertyId: string): TypedPart[] {
  return MORTGAGE.map(([name, category]) => ({
    ...emptyPart(propertyId),
    name,
    category,
    isCategoryGuessed: false,
  }));
}

/** A loan payment stays the same, but every month less of it is interest. */
const CHANGES_MONTHLY: CategoryId[] = ['mortgage_interest', 'principal'];

/** How the last payment to the same place was split. `past` is newest first. Null when none was. */
export function partsLikeLast(vendor: string, past: Expense[]): TypedPart[] | null {
  const wanted = vendor.trim().toLowerCase();
  const last = past.find(
    (expense) => expense.paymentId !== null && expense.vendor?.trim().toLowerCase() === wanted,
  );
  if (!wanted || !last) return null;
  return past
    .filter(({ paymentId }) => paymentId === last.paymentId)
    .map((expense) => ({
      ...partOf(expense),
      key: crypto.randomUUID(),
      amount: CHANGES_MONTHLY.includes(expense.category) ? '' : expense.amount,
    }));
}

const centsOf = (typed: string) => {
  const amount = readAmount(typed);
  return amount === null ? null : toCents(amount);
};

/** How much of the payment has no part yet. Null while an amount can't be read. */
export function leftToSplit(total: string, parts: TypedPart[]): string | null {
  const whole = centsOf(total);
  const amounts = parts.map(({ amount }) => (amount.trim() === '' ? 0 : centsOf(amount)));
  if (whole === null || amounts.includes(null)) return null;
  return fromCents(amounts.reduce<number>((left, cents) => left - (cents ?? 0), whole));
}

export interface SplitProgress {
  isDone: boolean;
  isTooMuch: boolean;
  words: string;
}

/** Null while an amount can't be read. A refund is split the same way, below zero. */
export function splitProgress(total: string, parts: TypedPart[]): SplitProgress | null {
  const left = leftToSplit(total, parts);
  if (left === null) return null;
  const cents = toCents(left);
  if (cents === 0) return { isDone: true, isTooMuch: false, words: t`It all adds up.` };
  const isTooMuch = cents > 0 !== (centsOf(total) ?? 0) > 0;
  const size = dollars(fromCents(Math.abs(cents)));
  return { isDone: false, isTooMuch, words: isTooMuch ? t`${size} too much` : t`${size} left to split` };
}

export function toParts(parts: TypedPart[]) {
  return parts.map(({ name, category, propertyId, amount, description, inServiceOn, depreciatesAs }) => ({
    name: name.trim() || null,
    category,
    propertyId: toPropertyId(propertyId),
    amount: typedAmount(amount),
    description: description.trim() || null,
    ...(category === 'improvement' ? { inServiceOn: inServiceOn || null, depreciatesAs } : {}),
  }));
}
