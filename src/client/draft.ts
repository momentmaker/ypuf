import type { CategoryId } from '../shared/categories.ts';
import { toCents } from '../shared/money.ts';
import type { Expense } from '../shared/records.ts';
import { ApiError } from './api.ts';
import { readAmount } from './format.ts';

/** Stands for a cost that belongs to no single property. */
export const SHARED = 'shared';

/** An expense as it is being typed. Empty text means not filled in yet. */
export interface Draft {
  propertyId: string;
  spentOn: string;
  vendor: string;
  category: CategoryId | '';
  description: string;
  amount: string;
  /** The category came from the vendor, so a different vendor may change it. */
  isCategoryGuessed: boolean;
}

export function emptyDraft(spentOn: string, propertyId: string): Draft {
  return {
    propertyId,
    spentOn,
    vendor: '',
    category: '',
    description: '',
    amount: '',
    isCategoryGuessed: true,
  };
}

export function draftOf(expense: Expense): Draft {
  return {
    propertyId: expense.propertyId ?? SHARED,
    spentOn: expense.spentOn,
    vendor: expense.vendor ?? '',
    category: expense.category,
    description: expense.description ?? '',
    amount: expense.amount,
    isCategoryGuessed: false,
  };
}

/** Most entries come in runs: a stack of receipts for the same house. */
export function nextDraft({ spentOn, propertyId }: Draft): Draft {
  return emptyDraft(spentOn, propertyId);
}

const normalize = (name: string) => name.trim().toLowerCase();

/** `past` is newest first. */
export function typeVendor(draft: Draft, vendor: string, past: Expense[]): Draft {
  if (!draft.isCategoryGuessed) return { ...draft, vendor };
  const last = past.find((expense) => expense.vendor && normalize(expense.vendor) === normalize(vendor));
  return { ...draft, vendor, category: last?.category ?? '' };
}

export function toFields(draft: Draft) {
  const amount = readAmount(draft.amount);
  if (amount === null) throw new ApiError('invalid_input', 'Write the amount like 45.10.');
  return {
    propertyId: draft.propertyId === SHARED ? null : draft.propertyId,
    spentOn: draft.spentOn,
    vendor: draft.vendor.trim() || null,
    category: draft.category,
    description: draft.description.trim() || null,
    amount,
  };
}

export function findTwin(draft: Draft, past: Expense[]): Expense | undefined {
  const amount = readAmount(draft.amount);
  if (amount === null) return undefined;
  return past.find((expense) => expense.fileCount === 0 && toCents(expense.amount) === toCents(amount));
}
