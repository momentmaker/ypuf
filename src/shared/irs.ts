import { t } from './translate.ts';

/** What the IRS says for tax year 2026, read on irs.gov on this day. Look all of it up again every December. */
export const IRS_CHECKED_ON = '2026-12-24';

/** The form these line numbers come from. */
export const FORM_YEAR = 2026;

export interface IrsPage {
  title: string;
  url: string;
}

export const IRS_PAGES = {
  scheduleE: {
    title: t`Instructions for Schedule E`,
    url: 'https://www.irs.gov/instructions/i1040se',
  },
  form8825: { title: t`Instructions for Form 8825`, url: 'https://www.irs.gov/instructions/i8825' },
  rentals: {
    title: t`Publication 527, Residential Rental Property`,
    url: 'https://www.irs.gov/publications/p527',
  },
  depreciation: {
    title: t`Publication 946, How To Depreciate Property`,
    url: 'https://www.irs.gov/publications/p946',
  },
  repairs: {
    title: t`Tangible property regulations: frequently asked questions`,
    url: 'https://www.irs.gov/businesses/small-businesses-self-employed/tangible-property-final-regulations',
  },
  contractors: {
    title: t`Instructions for Forms 1099-MISC and 1099-NEC`,
    url: 'https://www.irs.gov/instructions/i1099mec',
  },
  escrow: {
    title: t`Publication 530, Tax Information for Homeowners`,
    url: 'https://www.irs.gov/publications/p530',
  },
  mileage: {
    title: t`Standard mileage rates`,
    url: 'https://www.irs.gov/tax-professionals/standard-mileage-rates',
  },
} as const satisfies Record<string, IrsPage>;

/** Safe harbor for small costs, per invoice or item, for owners without audited financial statements. */
export const DE_MINIMIS_CENTS = 2_500_00;

/** Safe harbor for small taxpayers. The limit on a year's work is the lower of the share and the amount. */
export const SMALL_TAXPAYER = {
  mostReceiptsCents: 10_000_000_00,
  mostBuildingCents: 1_000_000_00,
  shareOfBuilding: 0.02,
  mostSpentCents: 10_000_00,
};

/** Upkeep of a building is routine when it is expected more than once in this many years. */
export const ROUTINE_YEARS = 10;

const CONTRACTOR_CENTS_BEFORE_2026 = 600_00;
const CONTRACTOR_CENTS = 2_000_00;

/** What someone has to be paid in a year before they may need a 1099-NEC. From 2027 it can rise with inflation. */
export function contractorThreshold(year: number): number {
  return year < 2026 ? CONTRACTOR_CENTS_BEFORE_2026 : CONTRACTOR_CENTS;
}

const SUNDAY = 0;
const SATURDAY = 6;

/** January 31 of the next year, or the Monday after when that falls on a weekend. */
export const contractorFormDue = (year: number): string => orMonday(new Date(Date.UTC(year + 1, 0, 31)));

/** April 15 of the next year, or the Monday after when that falls on a weekend. A holiday in Washington can add a day. */
export const taxReturnDue = (year: number): string => orMonday(new Date(Date.UTC(year + 1, 3, 15)));

function orMonday(due: Date): string {
  if (due.getUTCDay() === SATURDAY) due.setUTCDate(due.getUTCDate() + 2);
  if (due.getUTCDay() === SUNDAY) due.setUTCDate(due.getUTCDate() + 1);
  return due.toISOString().slice(0, 10);
}

interface MileageRate {
  from: string;
  to: string;
  centsPerMile: number;
}

/** Business miles. The IRS raised the 2026 rate in the middle of the year. */
export const MILEAGE_RATES: MileageRate[] = [
  { from: '2024-01-01', to: '2024-12-31', centsPerMile: 67 },
  { from: '2025-01-01', to: '2025-12-31', centsPerMile: 70 },
  { from: '2026-01-01', to: '2026-06-30', centsPerMile: 72.5 },
  { from: '2026-07-01', to: '2026-12-31', centsPerMile: 76 },
];

export function mileageRates(year: number): MileageRate[] {
  return MILEAGE_RATES.filter(({ from }) => from.startsWith(String(year)));
}
