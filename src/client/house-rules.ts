import { readAmount } from '../shared/format.ts';
import type { HouseRules } from '../shared/house-rules.ts';
import { AMOUNT_PATTERN, toCents } from '../shared/money.ts';
import { t } from '../shared/translate.ts';
import { ApiError } from './api.ts';

/** What an AI may do, as it is being typed. */
export interface TypedRules {
  books: boolean;
  limit: string;
  vendorIds: string[];
  notes: string;
}

const USUAL_LIMIT = '200.00';

export function startRules({ repairs, notes }: HouseRules): TypedRules {
  return {
    books: repairs !== null && repairs.vendors.length > 0,
    limit: repairs?.limit ?? USUAL_LIMIT,
    vendorIds: repairs?.vendors.map(({ id }) => id) ?? [],
    notes: notes ?? '',
  };
}

function toRepairRule({ limit, vendorIds }: TypedRules) {
  const amount = readAmount(limit);
  if (amount === null || !AMOUNT_PATTERN.test(amount) || toCents(amount) <= 0) {
    throw new ApiError('invalid_input', t`Write the most a repair may cost, like 200.`);
  }
  if (vendorIds.length === 0) throw new ApiError('invalid_input', t`Pick who it may book.`);
  return { limit: amount, vendorIds };
}

/** Everything that `set_house_rules` asks for. What ypuf writes to tenants stays the way it is. */
export function toRules(typed: TypedRules, before: HouseRules) {
  const { clusterId, reminderDays, tellsOfVisits, warnsOfFreeze, remindsSigners } = before;
  return {
    clusterId,
    reminderDays,
    tellsOfVisits,
    warnsOfFreeze,
    remindsSigners,
    repairs: typed.books ? toRepairRule(typed) : null,
    notes: typed.notes.trim() || null,
  };
}

/** Whether these are the rules that are saved, however somebody wrote them. A limit counts only with repairs allowed. */
export function isSaved(typed: TypedRules, rules: HouseRules): boolean {
  // Runs while somebody types, so it must not throw, whatever that is.
  const plainLimit = (limit: string) => {
    const amount = readAmount(limit);
    return amount === null ? limit : Number(amount).toFixed(2);
  };
  const plain = ({ books, limit, vendorIds, notes }: TypedRules) =>
    JSON.stringify([books && [plainLimit(limit), vendorIds.toSorted()], notes.trim()]);
  return plain(typed) === plain(startRules(rules));
}

export const withVendor = (ids: string[], id: string, isIn: boolean): string[] =>
  isIn ? [...ids, id] : ids.filter((one) => one !== id);
