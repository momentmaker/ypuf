import {
  CATEGORIES,
  CATEGORY_IDS,
  type CategoryFilter,
  type CategoryId,
  LOAN_CATEGORIES,
  LOANS,
} from '../shared/categories.ts';
import { fromCents, toCents } from '../shared/money.ts';
import type { YearSummary } from '../shared/records.ts';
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

type Spent = Pick<YearSummary, 'properties' | 'paidFromEscrow'>;

const isAbout =
  (propertyId: string | null | undefined) =>
  (one: { propertyId: string | null }): boolean =>
    propertyId === undefined || one.propertyId === propertyId;

/** What a lender paid out of the loan payments, for one rental or for all of them. */
export const paidOnce = (
  { paidFromEscrow }: Pick<Spent, 'paidFromEscrow'>,
  propertyId?: string | null,
): string =>
  fromCents(
    paidFromEscrow.filter(isAbout(propertyId)).reduce((cents, { amount }) => cents + toCents(amount), 0),
  );

/** Of one rental, of what was spent for all of them when it's null, or of everything without it. */
function amountsOf(spent: Spent, propertyId?: string | null): Went[] {
  const lines = spent.properties.filter(isAbout(propertyId)).flatMap((one) => one.lines);
  const centsOf = (categories: readonly CategoryId[]): number =>
    lines
      .filter(({ category }) => categories.includes(category))
      .reduce((cents, { total }) => cents + toCents(total), 0);
  // The lender paid these out of the loan payments, which are whole here.
  const fromLoan = toCents(paidOnce(spent, propertyId));
  const taxes = Math.min(fromLoan, Math.max(0, centsOf(['taxes'])));
  const counted: Partial<Record<CategoryId, number>> = { taxes, insurance: fromLoan - taxes };
  const others = CATEGORY_IDS.filter((id) => !LOAN_CATEGORIES.includes(id)).map(
    (id): Went => ({
      category: id,
      label: SHORT[id] ?? CATEGORIES[id].label,
      thing: costThing(id, ''),
      amount: fromCents(centsOf([id]) - (counted[id] ?? 0)),
    }),
  );
  const loans = fromCents(centsOf(LOAN_CATEGORIES));
  return [{ category: LOANS, label: t`Loans`, thing: 'bank', amount: loans }, ...others];
}

const sumOf = (went: Went[]): string =>
  fromCents(went.reduce((cents, { amount }) => cents + toCents(amount), 0));

/** All the money that left. What a lender paid out of the loan payments counts once. */
export const wentOut = (spent: Spent, propertyId?: string | null): string =>
  sumOf(amountsOf(spent, propertyId));

/** What the money went to, the most first. */
export function whereItWent(spent: Spent, propertyId?: string | null): Went[] {
  const all = amountsOf(spent, propertyId)
    .filter(({ amount }) => toCents(amount) !== 0)
    .toSorted((a, b) => toCents(b.amount) - toCents(a.amount));
  if (all.length <= MOST) return all;
  const rest = sumOf(all.slice(MOST - 1));
  return [
    ...all.slice(0, MOST - 1),
    { category: null, label: t`The small rest`, thing: 'boxes', amount: rest },
  ];
}
