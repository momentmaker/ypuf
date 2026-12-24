import { readAmount } from '../shared/format.ts';
import { type HouseRules, MOST_REMINDER_DAYS } from '../shared/house-rules.ts';
import { toCents } from '../shared/money.ts';
import { t } from '../shared/translate.ts';
import { ApiError } from './api.ts';

/** House rules as they are being typed. */
export interface TypedRules {
  reminds: boolean;
  days: string;
  books: boolean;
  limit: string;
  vendorIds: string[];
  tellsOfVisits: boolean;
  warnsOfFreeze: boolean;
  notes: string;
}

const USUAL_DAYS = '3';
const USUAL_LIMIT = '200.00';

export function startRules({
  reminderDays,
  repairs,
  tellsOfVisits,
  warnsOfFreeze,
  notes,
}: HouseRules): TypedRules {
  return {
    reminds: reminderDays !== null,
    days: reminderDays === null ? USUAL_DAYS : String(reminderDays),
    books: repairs !== null && repairs.vendors.length > 0,
    limit: repairs?.limit ?? USUAL_LIMIT,
    vendorIds: repairs?.vendors.map(({ id }) => id) ?? [],
    tellsOfVisits,
    warnsOfFreeze,
    notes: notes ?? '',
  };
}

function toRepairRule({ limit, vendorIds }: TypedRules) {
  const amount = readAmount(limit);
  if (amount === null || toCents(amount) <= 0) {
    throw new ApiError('invalid_input', t`Write the most a repair may cost, like 200.`);
  }
  if (vendorIds.length === 0) throw new ApiError('invalid_input', t`Pick who it may book.`);
  return { limit: amount, vendorIds };
}

/** The rules about messages, which can be tried out before they are saved. Days that make no sense yet count as none. */
export function messageRules({ reminds, days, tellsOfVisits, warnsOfFreeze }: TypedRules) {
  const wanted = Number(days);
  const isWithin = Number.isInteger(wanted) && wanted >= 1 && wanted <= MOST_REMINDER_DAYS;
  return { reminderDays: reminds && isWithin ? wanted : null, tellsOfVisits, warnsOfFreeze };
}

export function toRules(typed: TypedRules) {
  return {
    repairs: typed.books ? toRepairRule(typed) : null,
    ...messageRules(typed),
    notes: typed.notes.trim() || null,
  };
}

export const withVendor = (ids: string[], id: string, isIn: boolean): string[] =>
  isIn ? [...ids, id] : ids.filter((one) => one !== id);
