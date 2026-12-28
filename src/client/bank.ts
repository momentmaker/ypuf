import type { CategoryId } from '../shared/categories.ts';
import type { BankLineRecord } from '../shared/records.ts';
import { SHARED } from './draft.ts';

/** What someone says a bank line is, while they are choosing. `what` is empty until they choose. */
export interface Answer {
  /** Such as "rent <lease>", "bill <bill>", "booked <expense>", "expense", or "ignore". */
  what: string;
  propertyId: string;
  category: CategoryId | '';
  /** In the owner's own words. */
  name: string;
  vendor: string | null;
}

export const NO_ANSWER: Answer = { what: '', propertyId: '', category: '', name: '', vendor: null };

/** The answer ypuf would give. */
export function suggestedAnswer({ suggestion }: BankLineRecord): Answer | null {
  switch (suggestion?.as) {
    case 'rent':
      return { ...NO_ANSWER, what: `rent ${suggestion.leaseId}` };
    case 'bill':
      return { ...NO_ANSWER, what: `bill ${suggestion.billId}` };
    case 'booked':
      return { ...NO_ANSWER, what: `booked ${suggestion.expenseId}` };
    case 'expense': {
      const { propertyId, category, name, vendor } = suggestion;
      return { what: 'expense', propertyId: propertyId ?? SHARED, category, name: name ?? '', vendor };
    }
    default:
      return null;
  }
}

/** What somebody chose for the lines that aren't saved yet, maybe because something is still missing. */
export function withoutSettled(
  answers: Record<string, Answer>,
  settled: { lineId: string }[],
): Record<string, Answer> {
  const done = new Set(settled.map(({ lineId }) => lineId));
  return Object.fromEntries(Object.entries(answers).filter(([lineId]) => !done.has(lineId)));
}

/** The answer to send, or null while something is still missing. */
export function decisionFor(lineId: string, { what, propertyId, category, name, vendor }: Answer) {
  const [as, id] = what.split(' ');
  switch (as) {
    case 'rent':
      return { lineId, as, leaseId: id };
    case 'bill':
      return { lineId, as, billId: id };
    case 'booked':
      return { lineId, as, expenseId: id };
    case 'expense':
      if (propertyId === '' || category === '') return null;
      return {
        lineId,
        as,
        propertyId: propertyId === SHARED ? null : propertyId,
        category,
        name: name.trim() || null,
        vendor,
      };
    case 'ignore':
      return { lineId, as };
    default:
      return null;
  }
}
