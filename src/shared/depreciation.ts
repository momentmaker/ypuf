import type { PropertyKind } from './records.ts';
import { t } from './translate.ts';

/** Years over which the IRS spreads the cost of a building. */
export type RecoveryYears = 27.5 | 39;

/**
 * Thousandths of a percent of the cost, by the month the building was ready to rent.
 * Tables A-6 and A-7a in IRS Publication 946 (2025). The mid-month rule is already in them.
 */
const FIRST_YEAR: Record<RecoveryYears, number[]> = {
  27.5: [3485, 3182, 2879, 2576, 2273, 1970, 1667, 1364, 1061, 758, 455, 152],
  39: [2461, 2247, 2033, 1819, 1605, 1391, 1177, 963, 749, 535, 321, 107],
};

const WHOLE = 100_000;

/** Buildings ready to rent before these days follow older rules that ypuf doesn't know. */
const RULES_START: Record<RecoveryYears, string> = { 27.5: '1987-01-01', 39: '1993-05-13' };

function residentialRate(month: number, nth: number): number {
  const first = FIRST_YEAR[27.5];
  const isEarly = month < 6;
  if (nth <= 9) return 3636;
  if (nth <= 27) return isEarly === (nth % 2 === 0) ? 3637 : 3636;
  if (nth === 28) return isEarly ? (first[5 - month] ?? 0) : 3636;
  return nth === 29 && !isEarly ? (first[17 - month] ?? 0) : 0;
}

function commercialRate(month: number, nth: number): number {
  if (nth <= 39) return 2564;
  return nth === 40 ? (FIRST_YEAR[39][11 - month] ?? 0) : 0;
}

/** Thousandths of a percent to deduct in one year. */
export function depreciationRate(years: RecoveryYears, inServiceOn: string, year: number): number {
  const month = Number(inServiceOn.slice(5, 7)) - 1;
  const nth = year - Number(inServiceOn.slice(0, 4)) + 1;
  if (nth < 1) return 0;
  if (nth === 1) return FIRST_YEAR[years][month] ?? 0;
  return years === 39 ? commercialRate(month, nth) : residentialRate(month, nth);
}

export function depreciationCents(
  cents: number,
  years: RecoveryYears,
  inServiceOn: string,
  year: number,
): number {
  return Math.round((cents * depreciationRate(years, inServiceOn, year)) / WHOLE);
}

/**
 * Places rented by the night don't count as homes when most guests come and go, so they take the longer time.
 * Null when the kind of place doesn't say enough, or is land, which is never depreciated.
 */
export function recoveryYears(kind: PropertyKind): RecoveryYears | null {
  if (kind === 'single_family' || kind === 'multi_family') return 27.5;
  if (kind === 'commercial' || kind === 'short_term') return 39;
  return null;
}

/** The land's part of the whole, in percent, from a county's two values. */
export function landSharePercent(land: number, building: number): number | null {
  if (land < 0 || building < 0 || land + building === 0) return null;
  return Math.round((land / (land + building)) * 10_000) / 100;
}

export const BUILDING_FACTS = ['price', 'land_share', 'date'] as const;

/** What ypuf has to know before it can work out a building's depreciation. */
export type BuildingFact = (typeof BUILDING_FACTS)[number];

export interface Building {
  kind: PropertyKind;
  priceCents: number | null;
  landShareBasisPoints: number | null;
  /** The day it was first ready to rent. */
  inServiceOn: string | null;
}

export const ASSET_KINDS = ['building', 'five_year', 'fifteen_year'] as const;

/** How an improvement is depreciated: with the building, or faster as something of its own. */
export type AssetKind = (typeof ASSET_KINDS)[number];

/** Costs older than this are written off already. The first and last year are each a part of one. */
const ASSET_YEARS: Record<Exclude<AssetKind, 'building'>, number> = { five_year: 5, fifteen_year: 15 };

export interface Improvement {
  id: string;
  label: string;
  cents: number;
  inServiceOn: string;
  asset: AssetKind;
}

export interface Depreciated {
  /** Null for the building itself. */
  expenseId: string | null;
  label: string;
  costCents: number;
  inServiceOn: string;
  years: RecoveryYears;
  rate: number;
  cents: number;
}

export type Unworked = Omit<Depreciated, 'years' | 'rate' | 'cents'> & {
  why: 'five_year' | 'fifteen_year' | 'old_rules' | 'unknown_kind';
};

export interface DepreciationYear {
  items: Depreciated[];
  /** What the owner still has to tell ypuf about the building. */
  missing: BuildingFact[];
  /** Costs that need the owner's tax preparer. */
  unworked: Unworked[];
  cents: number;
}

export function buildingCents({
  priceCents,
  landShareBasisPoints,
}: Pick<Building, 'priceCents' | 'landShareBasisPoints'>): number | null {
  if (priceCents === null || landShareBasisPoints === null) return null;
  return priceCents - Math.round((priceCents * landShareBasisPoints) / 10_000);
}

const later = (a: string, b: string | null) => (b !== null && b > a ? b : a);

/** One year of depreciation for a rental and its improvements. Each improvement is spread over its own years. */
export function depreciate(building: Building, improvements: Improvement[], year: number): DepreciationYear {
  const years = recoveryYears(building.kind);
  const items: Depreciated[] = [];
  const unworked: Unworked[] = [];

  const add = (cost: Omit<Improvement, 'id'> & { id: string | null }) => {
    const { id: expenseId, label, cents: costCents, inServiceOn, asset } = cost;
    const age = year - Number(inServiceOn.slice(0, 4));
    if (age < 0) return;
    const known = { expenseId, label, costCents, inServiceOn };
    if (asset !== 'building') {
      if (age <= ASSET_YEARS[asset]) unworked.push({ ...known, why: asset });
    } else if (years === null) unworked.push({ ...known, why: 'unknown_kind' });
    else if (inServiceOn < RULES_START[years]) unworked.push({ ...known, why: 'old_rules' });
    else {
      const rate = depreciationRate(years, inServiceOn, year);
      if (rate > 0) {
        const cents = depreciationCents(costCents, years, inServiceOn, year);
        items.push({ ...known, years, rate, cents });
      }
    }
  };

  const cost = buildingCents(building);
  const isLand = building.kind === 'land';
  const missing: BuildingFact[] = isLand
    ? []
    : BUILDING_FACTS.filter(
        (fact) =>
          ({
            price: building.priceCents,
            land_share: building.landShareBasisPoints,
            date: building.inServiceOn,
          })[fact] === null,
      );
  if (!isLand && cost !== null && cost > 0 && building.inServiceOn !== null) {
    add({
      id: null,
      label: t`The building`,
      cents: cost,
      inServiceOn: building.inServiceOn,
      asset: 'building',
    });
  }
  for (const improvement of improvements) {
    add({ ...improvement, inServiceOn: later(improvement.inServiceOn, building.inServiceOn) });
  }
  return { items, missing, unworked, cents: items.reduce((sum, { cents }) => sum + cents, 0) };
}
