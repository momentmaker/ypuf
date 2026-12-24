import { CATEGORIES, CATEGORY_IDS, type CategoryId, isDeductible } from './categories.ts';
import type { BuildingFact, RecoveryYears, Unworked } from './depreciation.ts';
import { fromCents, toCents } from './money.ts';
import type { NameTotal, PropertyKind, SummaryLine } from './records.ts';
import type { Filing, OwnerShare } from './schedule-e.ts';
import { t } from './translate.ts';

const RETURNS_ARE_DONE = '05';

/** The year people are working on. Until returns are in, that is last year. */
export function yearToWorkOn(today: string): number {
  const [year = '', month = ''] = today.split('-');
  return Number(year) - (month < RETURNS_ARE_DONE ? 1 : 0);
}

/** One cost and what it adds to line 18 this year. */
export interface DepreciationLine {
  /** Null for the building itself. */
  expenseId: string | null;
  label: string;
  cost: string;
  inServiceOn: string;
  years: RecoveryYears;
  /** Such as "3.636%", from the IRS's own table. */
  percent: string;
  amount: string;
}

export interface CostForPreparer {
  expenseId: string | null;
  label: string;
  cost: string;
  inServiceOn: string;
  why: Unworked['why'];
}

/** One column of the worksheet. */
export interface TaxColumn {
  propertyId: string;
  name: string;
  address: string;
  kind: PropertyKind;
  /** For line 1b. */
  typeCode: string;
  typeLabel: string;
  daysRented: number | null;
  daysPersonal: number | null;
  /** What the owner's own stays change. */
  personalUse: string | null;
  owners: OwnerShare[];
  filing: Filing;
  /** Line 3. Null when no rent is recorded. */
  rent: string | null;
  /** Lines 5 to 17, and 19. Only those with something on them. */
  lines: SummaryLine[];
  /** What line 19 is made of, which the form asks to list. */
  others: NameTotal[];
  /** Line 18. */
  depreciation: {
    total: string;
    items: DepreciationLine[];
    missing: BuildingFact[];
    forPreparer: CostForPreparer[];
  };
  /** Line 20. */
  totalExpenses: string;
  /** Line 21, before any limit on losses. Null without rent. */
  net: string | null;
  improvementTotal: string;
  principalTotal: string;
  receipts: ReceiptCover;
}

/** How much of what was spent has something to show for it. */
export interface ReceiptCover {
  covered: string;
  spent: string;
  /** How many expenses have no receipt. */
  without: number;
}

export interface TaxWorksheet {
  year: number;
  /** The form the line numbers come from. */
  formYear: number;
  columns: TaxColumn[];
  /** For everything spent that year, shared costs too. */
  receipts: ReceiptCover;
  /** Costs that belong to no property, and so to no column. Null when there are none. */
  shared: { count: number; total: string } | null;
}

/** One line of the form. */
export interface FormLine {
  line: string;
  label: string;
  /** The expenses behind it. Null for the lines ypuf works out. */
  category: CategoryId | null;
  /** Null where nothing is recorded. */
  amountOf: (column: TaxColumn) => string | null;
}

const spentOn = (category: CategoryId): FormLine => ({
  line: CATEGORIES[category].scheduleELine ?? '',
  label: CATEGORIES[category].label,
  category,
  amountOf: ({ lines }) => lines.find((one) => one.category === category)?.total ?? null,
});

const workedOut = (line: string, label: string, amountOf: FormLine['amountOf']): FormLine => ({
  line,
  label,
  category: null,
  amountOf,
});

/** Every line of Part I that a rental can use, in the form's order. */
export const FORM_LINES: FormLine[] = [
  workedOut('3', t`Rents received`, ({ rent }) => rent),
  ...CATEGORY_IDS.filter((category) => isDeductible(category) && category !== 'other').map(spentOn),
  workedOut('18', t`Depreciation`, ({ depreciation: { items, total } }) => (items.length > 0 ? total : null)),
  spentOn('other'),
  workedOut('20', t`Total expenses`, ({ totalExpenses }) => totalExpenses),
  workedOut('21', t`Rent minus expenses`, ({ net }) => net),
];

/** In whole percent, rounded down so that 100% means all of it. Null when nothing was spent. */
export function receiptPercent({ covered, spent }: ReceiptCover): number | null {
  if (toCents(spent) <= 0) return null;
  return Math.min(100, Math.max(0, Math.floor((toCents(covered) / toCents(spent)) * 100)));
}

/** Null when nothing is recorded in any column. */
export function sumOfAmounts(amounts: (string | null)[]): string | null {
  const known = amounts.filter((amount) => amount !== null);
  return known.length === 0 ? null : fromCents(known.reduce((cents, amount) => cents + toCents(amount), 0));
}
