import type { CategoryId } from '../shared/categories.ts';
import { daysBetween } from '../shared/dates.ts';
import type { AssetKind } from '../shared/depreciation.ts';
import { guessCategory } from '../shared/expense-words.ts';
import { readAmount } from '../shared/format.ts';
import { toCents } from '../shared/money.ts';
import type { Expense, ExpenseName } from '../shared/records.ts';
import { t } from '../shared/translate.ts';
import { ApiError } from './api.ts';

/** Stands for a cost that belongs to no single property. */
export const SHARED = 'shared';

/** What an expense was for, in the owner's own words and on the tax form. */
export interface Purpose {
  name: string;
  category: CategoryId | '';
  /** The category came from the name or the vendor, so a different one may change it. */
  isCategoryGuessed: boolean;
}

/** An expense as it is being typed. Empty text means not filled in yet. */
export interface Draft extends Purpose {
  propertyId: string;
  spentOn: string;
  vendor: string;
  description: string;
  amount: string;
  /** Only for an improvement. */
  inServiceOn: string;
  depreciatesAs: AssetKind;
  /** The name came from the vendor, so a different vendor may change it. */
  isNameGuessed: boolean;
  /** The tax line that the receipt looks like, for when nothing else says. */
  looksLike: CategoryId | '';
}

export function emptyDraft(spentOn: string, propertyId: string): Draft {
  return {
    propertyId,
    spentOn,
    vendor: '',
    name: '',
    category: '',
    description: '',
    amount: '',
    inServiceOn: '',
    depreciatesAs: 'building',
    isCategoryGuessed: true,
    isNameGuessed: true,
    looksLike: '',
  };
}

export function draftOf(expense: Expense): Draft {
  return {
    propertyId: expense.propertyId ?? SHARED,
    spentOn: expense.spentOn,
    vendor: expense.vendor ?? '',
    name: expense.name ?? '',
    category: expense.category,
    description: expense.description ?? '',
    amount: expense.amount,
    inServiceOn: expense.inServiceOn ?? '',
    depreciatesAs: expense.depreciatesAs ?? 'building',
    isCategoryGuessed: false,
    isNameGuessed: false,
    looksLike: '',
  };
}

/** Most entries come in runs: a stack of receipts for the same house. */
/** Whether there is anything in it that somebody would miss. */
export const isStarted = ({ vendor, name, description, amount }: Draft): boolean =>
  [vendor, name, description, amount].some((typed) => typed !== '');

export function nextDraft({ spentOn, propertyId }: Draft): Draft {
  return emptyDraft(spentOn, propertyId);
}

const normalize = (text: string) => text.trim().toLowerCase();

export const paidTo = (vendor: string, past: Expense[]): Expense[] =>
  past.filter((expense) => expense.vendor && normalize(expense.vendor) === normalize(vendor));

/** `past` is newest first. */
const lastPaidTo = (vendor: string, past: Expense[]) => paidTo(vendor, past)[0];

export function typeVendor(draft: Draft, vendor: string, past: Expense[]): Draft {
  if (!draft.isNameGuessed) return { ...draft, vendor };
  const last = lastPaidTo(vendor, past);
  return {
    ...draft,
    vendor,
    name: last?.name ?? '',
    category: draft.isCategoryGuessed ? (last?.category ?? draft.looksLike) : draft.category,
  };
}

/** A name the owner uses brings its tax line along. For a new one, its words may say which line it is. */
export function typeName<Typed extends Purpose>(
  typed: Typed,
  name: string,
  names: ExpenseName[],
  fallback: CategoryId | '' = '',
): Typed {
  const known = names.find((one) => normalize(one.name) === normalize(name));
  if (known) return { ...typed, name, category: known.category, isCategoryGuessed: true };
  if (!typed.isCategoryGuessed) return { ...typed, name };
  return { ...typed, name, category: guessCategory(name) ?? fallback };
}

export function typeDraftName(draft: Draft, name: string, names: ExpenseName[], past: Expense[]): Draft {
  const usual = lastPaidTo(draft.vendor, past)?.category ?? draft.looksLike;
  return { ...typeName(draft, name, names, usual), isNameGuessed: name.trim() === '' };
}

export function typedAmount(typed: string): string {
  const amount = readAmount(typed);
  if (amount === null) throw new ApiError('invalid_input', t`Write the amount like 45.10.`);
  return amount;
}

export const toPropertyId = (typed: string): string | null => (typed === SHARED ? null : typed);

export function toFields(draft: Draft) {
  return {
    propertyId: toPropertyId(draft.propertyId),
    spentOn: draft.spentOn,
    vendor: draft.vendor.trim() || null,
    name: draft.name.trim() || null,
    category: draft.category,
    description: draft.description.trim() || null,
    amount: typedAmount(draft.amount),
    ...(draft.category === 'improvement'
      ? { inServiceOn: draft.inServiceOn || null, depreciatesAs: draft.depreciatesAs }
      : {}),
  };
}

/** Something bought again within a few days for the same price is rarer than the same receipt twice. */
const SAME_RECEIPT_DAYS = 7;

/** An expense that this receipt may already be filed under, such as when it came by email, too. */
export function findFiled(draft: Draft, past: Expense[]): Expense | undefined {
  const amount = readAmount(draft.amount);
  const store = draft.vendor.trim().toLowerCase();
  if (amount === null || store === '' || draft.spentOn === '') return undefined;
  return past.find(
    (expense) =>
      expense.fileCount > 0 &&
      expense.vendor?.trim().toLowerCase() === store &&
      toCents(expense.paymentTotal ?? expense.amount) === toCents(amount) &&
      Math.abs(daysBetween(expense.spentOn, draft.spentOn)) <= SAME_RECEIPT_DAYS,
  );
}

export function findTwin(draft: Draft, past: Expense[]): Expense | undefined {
  const amount = readAmount(draft.amount);
  if (amount === null) return undefined;
  return past.find((expense) => expense.fileCount === 0 && toCents(expense.amount) === toCents(amount));
}
