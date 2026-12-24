import { BUILDINGS, type Building } from './buildings.ts';
import { t } from './translate.ts';

/** Property is taxed at so many dollars for each $100 of value. This is a round number near what most homes here pay. */
export const USUAL_TAX_RATE = 2;

export const COUNTIES = {
  travis: { name: 'Travis', district: 'Travis Central Appraisal District' },
  williamson: { name: 'Williamson', district: 'Williamson Central Appraisal District' },
} as const satisfies Record<string, { name: string; district: string }>;

export type CountyId = keyof typeof COUNTIES;

export const COUNTY_IDS = Object.keys(COUNTIES) as [CountyId, ...CountyId[]];

/** Kinds of building that appraisal districts keep apart. Homes are only compared with their own kind. */
export const PARCEL_BUILDINGS = {
  ...(Object.fromEntries(Object.entries(BUILDINGS).map(([id, { label }]) => [id, label])) as Record<
    Building,
    string
  >),
  /** Williamson doesn't tell triplexes and fourplexes apart. */
  three_or_more: t`Building with 3 or more units`,
  rural: t`Home on rural land`,
} as const;

export type ParcelBuilding = keyof typeof PARCEL_BUILDINGS;

/** One home, as its county appraises it. Values are whole dollars, as the county writes them. */
export interface CountyHome {
  county: CountyId;
  account: string;
  taxYear: number;
  address: string;
  city: string | null;
  zip: string | null;
  building: ParcelBuilding;
  neighborhood: string;
  /** The county's grade for how well the building is made. */
  class: string;
  livingArea: number;
  yearBuilt: number | null;
  landValue: number;
  buildingValue: number;
  marketValue: number;
  /** What the owner pays tax on before exemptions. Lower than the market value when a cap holds it down. */
  appraisedValue: number;
  lastYearValue: number | null;
}

/** A similar home, and what the owner's home would be worth if the county treated both the same. */
export interface Comparable extends CountyHome {
  /** What the county puts on each square foot of the building, in dollars and cents. */
  buildingRate: number;
  adjustedValue: number;
}

/** How far a similar home may be from the owner's in size and age. */
export interface Closeness {
  sizePercent: number;
  years: number;
}

export const VERDICTS = ['protest', 'small', 'capped', 'fair', 'unknown'] as const;

/**
 * protest: similar homes are valued clearly lower.
 * small: they are a little lower, but not by enough to be worth a trip.
 * capped: they are lower, but a cap already holds the owner's tax below that.
 * fair: they are valued the same or higher, so this comparison is no reason to protest.
 * unknown: there aren't enough similar homes to say.
 */
export type Verdict = (typeof VERDICTS)[number];

/** How protests like this one went. See src/server/taxes/odds.ts. */
export interface Odds {
  protests: number;
  loweredPercent: number;
  /** How much the value came down, in percent, when it did. Half of them got between low and high. */
  usualCutPercent: number;
  lowCutPercent: number;
  highCutPercent: number;
}

export interface TaxCase {
  verdict: Verdict;
  home: CountyHome;
  buildingRate: number;
  closeness: Closeness | null;
  /** How many homes are that close. Only the nearest in size are in `comparables`. */
  found: number;
  /** From the lowest adjusted value to the highest. */
  comparables: Comparable[];
  /** The middle one of the adjusted values, and so what the owner can say the home should be valued at. */
  opinion: number | null;
  /** How far the county's value is above that, in percent of the county's value. Negative when it is below. */
  gapPercent: number | null;
  /** What it could save in a year's tax. Both are estimates. */
  savings: { ifTheyAgree: number; usually: number } | null;
  odds: Odds | null;
}

export type TaxCaseSummary = Omit<TaxCase, 'comparables'>;

/** Which list of values a county's homes came from. */
export interface CountyRoll {
  county: CountyId;
  taxYear: number;
  stage: 'preliminary' | 'certified';
  asOf: string;
  loadedAt: string;
}

export interface Season {
  taxYear: number;
  /** The last day to protest this year's value. */
  deadline: string;
  isOpen: boolean;
}

export const PROTEST_STATUSES = ['prepared', 'filed', 'hearing', 'decided', 'dropped'] as const;

export type ProtestStatus = (typeof PROTEST_STATUSES)[number];

export interface Protest {
  id: string;
  clusterId: string;
  propertyId: string;
  taxYear: number;
  status: ProtestStatus;
  /** The date on the county's notice. The deadline depends on it. */
  noticeDate: string | null;
  noticeValue: string | null;
  opinionValue: string | null;
  filedOn: string | null;
  /** The date and time on the county's letter, as it is written there. */
  hearingAt: string | null;
  resultValue: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * chosen: somebody picked it. matched: the address left no doubt.
 * choose: it could be one of several. not_found: no home at that address.
 * not_covered: outside the counties ypuf knows. no_data: this install has no county data.
 */
export type RecordMatch = 'chosen' | 'matched' | 'choose' | 'not_found' | 'not_covered' | 'no_data';

export interface PropertyTaxes<Case = TaxCase> {
  propertyId: string;
  clusterId: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  nickname: string | null;
  match: RecordMatch;
  /** The homes it could be. Only when somebody has to choose. */
  choices: CountyHome[];
  /** Dollars for each $100 of value. */
  taxRate: number;
  isUsualTaxRate: boolean;
  /** The lender pays the tax out of escrow, so ypuf adds no bill for it. */
  lenderPays: boolean;
  /** Only for a home the owner lives in, so a rental shouldn't have one. */
  hasHomestead: boolean;
  roll: CountyRoll | null;
  season: Season | null;
  case: Case | null;
  /** Newest year first. */
  protests: Protest[];
}

export interface TaxOverview {
  rolls: CountyRoll[];
  /** The next May deadline, for a notice that comes at the usual time. */
  nextSeason: Season;
  properties: PropertyTaxes<TaxCaseSummary>[];
}

/** What anyone may see about a home without an account. */
export interface PublicHome {
  county: CountyId;
  account: string;
  address: string;
  city: string | null;
  zip: string | null;
  building: ParcelBuilding;
  livingArea: number;
  yearBuilt: number | null;
  marketValue: number;
}

export interface PublicAnswer {
  home: PublicHome;
  taxYear: number;
  asOf: string;
  verdict: Verdict;
  opinion: number | null;
  /** The lowest and highest of what similar homes say. */
  range: [lowest: number, highest: number] | null;
  comparedWith: number;
  gapPercent: number | null;
  savings: TaxCase['savings'];
  odds: Odds | null;
  season: Season;
  nextSeason: Season;
}

export type PublicCheck =
  | { kind: 'answer'; answer: PublicAnswer }
  | { kind: 'choose'; homes: PublicHome[] }
  | { kind: 'not_found' }
  | { kind: 'no_data' };
