import { CATEGORIES, CATEGORY_IDS, type CategoryId, isDeductible } from './categories.ts';
import type { BuildingFact, RecoveryYears, Unworked } from './depreciation.ts';
import { fromCents, toCents } from './money.ts';
import type { NameTotal, PropertyKind, SummaryLine } from './records.ts';
import type { Filing, OwnerShare } from './schedule-e.ts';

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
  receipts: {
    /** Spent with something to show for it. */
    covered: string;
    /** Everything spent, without loan principal. */
    spent: string;
    /** How many expenses have no receipt. */
    without: number;
  };
}

export interface TaxWorksheet {
  year: number;
  /** The form the line numbers come from. */
  formYear: number;
  columns: TaxColumn[];
  /** Costs that belong to no property, and so to no column. Null when there are none. */
  shared: { count: number; total: string } | null;
}

/** One line of the form, across every column. */
export interface FormRow {
  line: string;
  label: string;
  /** One for each column. Null where nothing is recorded. */
  amounts: (string | null)[];
  /** The expenses behind it. Null for the lines ypuf works out. */
  category: CategoryId | null;
}

/** Every line of Part I that a rental can use, in the form's order and with the empty ones too. */
export function formRows(columns: TaxColumn[]): FormRow[] {
  const spentOn = (category: CategoryId): FormRow => ({
    line: CATEGORIES[category].scheduleELine ?? '',
    label: CATEGORIES[category].label,
    amounts: columns.map(({ lines }) => lines.find((line) => line.category === category)?.total ?? null),
    category,
  });
  const workedOut = (
    line: string,
    label: string,
    amountOf: (column: TaxColumn) => string | null,
  ): FormRow => ({
    line,
    label,
    amounts: columns.map(amountOf),
    category: null,
  });
  return [
    workedOut('3', 'Rents received', ({ rent }) => rent),
    ...CATEGORY_IDS.filter((category) => isDeductible(category) && category !== 'other').map(spentOn),
    workedOut('18', 'Depreciation', ({ depreciation: { items, total } }) =>
      items.length > 0 ? total : null,
    ),
    spentOn('other'),
    workedOut('20', 'Total expenses', ({ totalExpenses }) => totalExpenses),
    workedOut('21', 'Rent minus expenses', ({ net }) => net),
  ];
}

/** Null when nothing is recorded in any column. */
export function sumOfAmounts(amounts: (string | null)[]): string | null {
  const known = amounts.filter((amount) => amount !== null);
  return known.length === 0 ? null : fromCents(known.reduce((cents, amount) => cents + toCents(amount), 0));
}
