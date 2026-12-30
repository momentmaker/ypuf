import {
  CATEGORIES,
  CATEGORY_IDS,
  type CategoryFilter,
  type CategoryId,
  LOAN_CATEGORIES,
  LOANS,
} from '../shared/categories.ts';
import { fromCents, toCents } from '../shared/money.ts';
import type { PropertySummary } from '../shared/records.ts';
import { t } from '../shared/translate.ts';
import { costThing } from './pictures.ts';
import type { ThingName } from './ui/thing-names.ts';

export interface Went {
  /** Finds the expenses behind it. Null for the small rest of them. */
  category: CategoryFilter | null;
  label: string;
  thing: ThingName;
  /** Negative when more came back than went out. */
  amount: string;
}

const SHORT: Partial<Record<CategoryId, string>> = {
  improvement: t`Bought to last`,
  legal_professional: t`Lawyers and accountants`,
};

/** More than this, and the small ones are in the way of the big ones. */
const MOST = 9;

/** What the money went to, the most first. */
export function whereItWent(homes: Pick<PropertySummary, 'lines'>[]): Went[] {
  const lines = homes.flatMap((one) => one.lines);
  const amountOf = (categories: readonly CategoryId[]): string =>
    fromCents(
      lines
        .filter(({ category }) => categories.includes(category))
        .reduce((cents, { total }) => cents + toCents(total), 0),
    );
  const others = CATEGORY_IDS.filter((id) => !LOAN_CATEGORIES.includes(id)).map(
    (id): Went => ({
      category: id,
      label: SHORT[id] ?? CATEGORIES[id].label,
      thing: costThing(id, ''),
      amount: amountOf([id]),
    }),
  );
  const loans: Went = { category: LOANS, label: t`Loans`, thing: 'bank', amount: amountOf(LOAN_CATEGORIES) };
  const all = [loans, ...others]
    .filter(({ amount }) => toCents(amount) !== 0)
    .toSorted((a, b) => toCents(b.amount) - toCents(a.amount));
  if (all.length <= MOST) return all;
  const rest = all.slice(MOST - 1).reduce((cents, { amount }) => cents + toCents(amount), 0);
  return [
    ...all.slice(0, MOST - 1),
    { category: null, label: t`Everything else`, thing: 'boxes', amount: fromCents(rest) },
  ];
}
