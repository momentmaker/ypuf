import type { Closeness, Comparable, CountyHome } from '../../shared/taxes.ts';

/** Tried in order, so that homes further away in size or age only count when there aren't enough closer ones. */
const STEPS: readonly Closeness[] = [
  { sizePercent: 10, years: 5 },
  { sizePercent: 15, years: 10 },
  { sizePercent: 25, years: 15 },
];
export const WIDEST: Closeness = { sizePercent: 25, years: 15 };

const PLENTY = 10;
export const FEWEST = 5;
const MOST = 15;

export interface Comparison {
  closeness: Closeness;
  /** How many homes are this close. Only the nearest in size are compared. */
  found: number;
  comparables: Comparable[];
}

export function buildingRate({ buildingValue, livingArea }: CountyHome): number {
  return Math.round((buildingValue / livingArea) * 100) / 100;
}

function isSameKind(home: CountyHome, other: CountyHome): boolean {
  return (
    other.account !== home.account &&
    other.county === home.county &&
    other.taxYear === home.taxYear &&
    other.neighborhood === home.neighborhood &&
    other.building === home.building &&
    other.class === home.class
  );
}

/** A home built during the tax year has only part of its value yet. */
const isFinished = ({ yearBuilt, taxYear }: CountyHome): boolean => yearBuilt !== null && yearBuilt < taxYear;

function isClose(home: CountyHome, other: CountyHome, { sizePercent, years }: Closeness): boolean {
  if (Math.abs(other.livingArea - home.livingArea) * 100 > home.livingArea * sizePercent) return false;
  if (home.yearBuilt === null || other.yearBuilt === null) return false;
  return Math.abs(other.yearBuilt - home.yearBuilt) <= years;
}

/** The owner's own land, plus the owner's own size at what the county puts on each foot of the other home. */
function adjust(home: CountyHome, other: CountyHome): Comparable {
  const rate = buildingRate(other);
  return {
    ...other,
    buildingRate: rate,
    adjustedValue: home.landValue + Math.round(rate * home.livingArea),
  };
}

export function median(values: readonly number[]): number {
  if (values.length === 0) throw new Error('There is no median of nothing');
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle] ?? 0;
  return sorted.length % 2 ? upper : Math.round(((sorted[middle - 1] ?? 0) + upper) / 2);
}

/**
 * The homes to hold this one up against. The rules look at what a home is, never at its value,
 * so homes that hurt the owner's case are in it as much as homes that help.
 *
 * Null when there is no fair way to compare: too few similar homes, a home whose age the county doesn't say,
 * or one on rural land, where barns and acres count for more than the house.
 */
export function compare(home: CountyHome, neighbors: readonly CountyHome[]): Comparison | null {
  if (home.building === 'rural') return null;
  const alike = neighbors.filter((other) => isSameKind(home, other) && isFinished(other));
  const searches = STEPS.map((closeness) => ({
    closeness,
    homes: alike.filter((other) => isClose(home, other, closeness)),
  }));
  const search = searches.find(({ homes }) => homes.length >= PLENTY) ?? searches.at(-1);
  if (!search || search.homes.length < FEWEST) return null;
  const gap = (other: CountyHome) => Math.abs(other.livingArea - home.livingArea);
  const nearest = search.homes
    .toSorted((a, b) => gap(a) - gap(b) || a.account.localeCompare(b.account))
    .slice(0, MOST);
  return {
    closeness: search.closeness,
    found: search.homes.length,
    comparables: nearest
      .map((other) => adjust(home, other))
      .toSorted((a, b) => a.adjustedValue - b.adjustedValue || a.account.localeCompare(b.account)),
  };
}
