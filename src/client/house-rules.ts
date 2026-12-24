import { readAmount } from '../shared/format.ts';
import type { HouseRules } from '../shared/house-rules.ts';
import { toCents } from '../shared/money.ts';
import { ApiError } from './api.ts';

/** House rules as they are being typed. */
export interface TypedRules {
  reminds: boolean;
  days: string;
  books: boolean;
  limit: string;
  vendorIds: string[];
  notes: string;
}

const USUAL_DAYS = '3';
const USUAL_LIMIT = '200.00';

export function startRules({ reminderDays, repairs, notes }: HouseRules): TypedRules {
  return {
    reminds: reminderDays !== null,
    days: reminderDays === null ? USUAL_DAYS : String(reminderDays),
    books: repairs !== null && repairs.vendors.length > 0,
    limit: repairs?.limit ?? USUAL_LIMIT,
    vendorIds: repairs?.vendors.map(({ id }) => id) ?? [],
    notes: notes ?? '',
  };
}

function toRepairRule({ limit, vendorIds }: TypedRules) {
  const amount = readAmount(limit);
  if (amount === null || toCents(amount) <= 0) {
    throw new ApiError('invalid_input', 'Write the most a repair may cost, like 200.');
  }
  if (vendorIds.length === 0) throw new ApiError('invalid_input', 'Pick who it may book.');
  return { limit: amount, vendorIds };
}

export function toRules(typed: TypedRules) {
  return {
    reminderDays: typed.reminds ? Number(typed.days) : null,
    repairs: typed.books ? toRepairRule(typed) : null,
    notes: typed.notes.trim() || null,
  };
}

export const withVendor = (ids: string[], id: string, isIn: boolean): string[] =>
  isIn ? [...ids, id] : ids.filter((one) => one !== id);
