export interface Category {
  label: string;
  /** Line on the 2026 Schedule E. Null when what was paid isn't deducted that year, or ever. */
  scheduleELine: string | null;
  covers: string;
}

export const CATEGORIES = {
  advertising: { label: 'Advertising', scheduleELine: '5', covers: 'listing fees, signs' },
  auto_travel: { label: 'Auto and travel', scheduleELine: '6', covers: 'mileage and trips to the property' },
  cleaning_maintenance: {
    label: 'Cleaning and maintenance',
    scheduleELine: '7',
    covers: 'cleaning, lawn, pest control, routine upkeep',
  },
  commissions: { label: 'Commissions', scheduleELine: '8', covers: 'leasing agent fees' },
  insurance: { label: 'Insurance', scheduleELine: '9', covers: 'landlord, flood, and umbrella policies' },
  legal_professional: {
    label: 'Legal and other professional fees',
    scheduleELine: '10',
    covers: 'attorney, accountant, tax protest fees',
  },
  management_fees: { label: 'Management fees', scheduleELine: '11', covers: 'property manager, software' },
  mortgage_interest: {
    label: 'Mortgage interest paid to banks, etc.',
    scheduleELine: '12',
    covers: 'interest only, never principal',
  },
  vehicle_loan_interest: {
    label: 'Vehicle loan interest',
    scheduleELine: '13a',
    covers: 'vehicle loan interest',
  },
  other_interest: {
    label: 'Other interest',
    scheduleELine: '13b',
    covers: 'interest on other loans and cards',
  },
  repairs: { label: 'Repairs', scheduleELine: '14', covers: 'fixes that keep the property working' },
  supplies: { label: 'Supplies', scheduleELine: '15', covers: 'filters, bulbs, small tools' },
  taxes: { label: 'Taxes', scheduleELine: '16', covers: 'property tax' },
  utilities: { label: 'Utilities', scheduleELine: '17', covers: 'water, power, gas, trash, internet' },
  other: { label: 'Other', scheduleELine: '19', covers: 'HOA dues, licenses, anything else' },
  principal: {
    label: 'Loan principal or escrow',
    scheduleELine: null,
    covers:
      'the part of a loan payment that pays the loan down, or that the lender sets aside for taxes and insurance: worth recording, never deducted',
  },
  improvement: {
    label: 'Improvement (depreciated)',
    scheduleELine: null,
    covers: 'new roof, HVAC, remodels, appliances: depreciated over years, not deducted at once',
  },
} as const satisfies Record<string, Category>;

export type CategoryId = keyof typeof CATEGORIES;

export const CATEGORY_IDS = Object.keys(CATEGORIES) as [CategoryId, ...CategoryId[]];

/** Filters expenses down to those on a line of the form, leaving out improvements and loan principal. */
export const DEDUCTIBLE = 'deductible';

export const isDeductible = (id: CategoryId): boolean => CATEGORIES[id].scheduleELine !== null;

/** Such as "Line 7, Cleaning and maintenance". */
export function taxLine(id: CategoryId): string {
  const { label, scheduleELine } = CATEGORIES[id];
  return scheduleELine === null ? label : `Line ${scheduleELine}, ${label}`;
}
