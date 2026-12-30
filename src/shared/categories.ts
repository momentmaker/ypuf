import { t } from './translate.ts';

export interface Category {
  label: string;
  /** Line on the 2026 Schedule E. Null when what was paid isn't deducted that year, or ever. */
  scheduleELine: string | null;
  covers: string;
}

export const CATEGORIES = {
  advertising: { label: t`Advertising`, scheduleELine: '5', covers: t`listing fees, signs` },
  auto_travel: {
    label: t`Auto and travel`,
    scheduleELine: '6',
    covers: t`mileage and trips to the property`,
  },
  cleaning_maintenance: {
    label: t`Cleaning and maintenance`,
    scheduleELine: '7',
    covers: t`cleaning, lawn, pest control, routine upkeep`,
  },
  commissions: { label: t`Commissions`, scheduleELine: '8', covers: t`leasing agent fees` },
  insurance: { label: t`Insurance`, scheduleELine: '9', covers: t`landlord, flood, and umbrella policies` },
  legal_professional: {
    label: t`Legal and other professional fees`,
    scheduleELine: '10',
    covers: t`attorney, accountant, tax protest fees`,
  },
  management_fees: { label: t`Management fees`, scheduleELine: '11', covers: t`property manager, software` },
  mortgage_interest: {
    label: t`Mortgage interest paid to banks, etc.`,
    scheduleELine: '12',
    covers: t`interest only, never principal`,
  },
  vehicle_loan_interest: {
    label: t`Vehicle loan interest`,
    scheduleELine: '13a',
    covers: t`vehicle loan interest`,
  },
  other_interest: {
    label: t`Other interest`,
    scheduleELine: '13b',
    covers: t`interest on other loans and cards`,
  },
  repairs: { label: t`Repairs`, scheduleELine: '14', covers: t`fixes that keep the property working` },
  supplies: { label: t`Supplies`, scheduleELine: '15', covers: t`filters, bulbs, small tools` },
  taxes: { label: t`Taxes`, scheduleELine: '16', covers: t`property tax` },
  utilities: { label: t`Utilities`, scheduleELine: '17', covers: t`water, power, gas, trash, internet` },
  other: { label: t`Other`, scheduleELine: '19', covers: t`HOA dues, licenses, anything else` },
  principal: {
    label: t`Loan principal or escrow`,
    scheduleELine: null,
    covers: t`the part of a loan payment that pays the loan down, or that the lender sets aside for taxes and insurance: worth recording, never deducted`,
  },
  improvement: {
    label: t`Improvement (depreciated)`,
    scheduleELine: null,
    covers: t`new roof, HVAC, remodels, appliances: depreciated over years, not deducted at once`,
  },
} as const satisfies Record<string, Category>;

export type CategoryId = keyof typeof CATEGORIES;

export const CATEGORY_IDS = Object.keys(CATEGORIES) as [CategoryId, ...CategoryId[]];

/** Filters expenses down to those on a line of the form, leaving out improvements and loan principal. */
export const DEDUCTIBLE = 'deductible';

/** Filters expenses down to whole loan payments: interest, principal, and escrow. */
export const LOANS = 'loans';

/** The loan on a home, and not the one on a truck. */
export const LOAN_CATEGORIES: readonly CategoryId[] = ['mortgage_interest', 'other_interest', 'principal'];

export type CategoryFilter = CategoryId | typeof DEDUCTIBLE | typeof LOANS;

export const isDeductible = (id: CategoryId): boolean => CATEGORIES[id].scheduleELine !== null;

/** Such as "Line 7, Cleaning and maintenance". */
export function taxLine(id: CategoryId): string {
  const { label, scheduleELine } = CATEGORIES[id];
  return scheduleELine === null ? label : t`Line ${scheduleELine}, ${label}`;
}
