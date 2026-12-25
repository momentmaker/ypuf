import type { BillChange } from './bill-changes.ts';
import { daysBetween, longDate } from './dates.ts';
import { listOf, wholeAmount } from './format.ts';
import { fromCents, toCents } from './money.ts';
import { plural, t } from './translate.ts';

/** A home that was listed for rent, and what they asked for it. */
export interface SimilarHome {
  address: string;
  rent: string;
  bedrooms: number | null;
  bathrooms: number | null;
  squareFeet: number | null;
  miles: number | null;
  listedOn: string | null;
  /** How long it was up, or has been. Null when nobody knows, or it says nothing. */
  days: number | null;
  /** Nobody asks for it anymore, most often because it's rented. */
  isGone: boolean;
}

export interface NearbyRents {
  lookedUpOn: string;
  /** The most similar first. */
  homes: SimilarHome[];
  /** What the middle half of them ask. Null when there are too few to say. */
  range: { low: string; middle: string; high: string } | null;
}

/** HUD's Fair Market Rent for the ZIP code. */
export interface GovernmentRent {
  rent: string;
  bedrooms: number;
  year: number;
}

export interface RentAdvice {
  leaseId: string;
  rent: string;
  /** The first day of the first lease with this rent. */
  since: string;
  /** Null when the rent has always been the same, as far as ypuf knows. */
  lastRaise: { on: string; before: string } | null;
  endsOn: string | null;
  address: string;
  bedrooms: number | null;
  bathrooms: number | null;
  squareFeet: number | null;
  /** Repeating bills that cost something else than a year ago. For the whole building when it has several units. */
  billChanges: BillChange[];
  /** What those come to a month, for this rental alone. */
  billsUpPerMonth: string;
  government: GovernmentRent | null;
  nearby: NearbyRents | null;
  /**
   * none: there is no new rent to pick, because the lease is renewed or over, or it isn't a home. early: not until
   * lookupFrom. recent: it was looked up in the last 30 days. off: this install has no key. used_up: no more for now.
   * ready: a person can look.
   */
  lookup: 'none' | 'early' | 'recent' | 'off' | 'used_up' | 'ready';
  /** Null unless it's too early. */
  lookupFrom: string | null;
}

/** Such as "3 bedrooms" and "1,850 square feet". Leaves out what nobody knows. */
export function sizeOf({
  bedrooms,
  bathrooms,
  squareFeet,
}: Pick<SimilarHome, 'bedrooms' | 'bathrooms' | 'squareFeet'>): string[] {
  return [
    ...(bedrooms === null ? [] : [plural(bedrooms, 'bedroom')]),
    ...(bathrooms === null ? [] : [plural(bathrooms, 'bathroom')]),
    ...(squareFeet === null ? [] : [t`${squareFeet.toLocaleString('en-US')} square feet`]),
  ];
}

/** For an owner to give to their own AI, whether or not it's connected to ypuf. */
export function requestToFindRents(advice: RentAdvice): string {
  const { address, rent, endsOn } = advice;
  const facts = sizeOf(advice);
  return [
    facts.length > 0
      ? t`My rental at ${address} has ${listOf(facts)}, and rents for ${wholeAmount(rent)} a month.`
      : t`My rental at ${address} rents for ${wholeAmount(rent)} a month.`,
    ...(endsOn === null ? [] : [t`The lease ends ${longDate(endsOn)}.`]),
    t`Check ypuf for what my bills went up by, if you can. Then search the web for similar homes for rent nearby. Give me at least 5, each with the address, the rent, the size, how long it’s been up, and the link. Only count the ones you opened, and say so if you find too few. Then tell me what most of them ask. I pick the number.`,
  ].join(' ');
}

const FEWEST_FOR_A_RANGE = 4;

/** The ones with as many bedrooms, unless there are too few of those. */
export function homesLike(homes: SimilarHome[], bedrooms: number | null): SimilarHome[] {
  const same = homes.filter((home) => home.bedrooms === bedrooms);
  return same.length >= FEWEST_FOR_A_RANGE ? same : homes;
}

/** The middle half, to the nearest $5. */
export function rangeOf(homes: SimilarHome[], bedrooms: number | null): NearbyRents['range'] {
  const counted = homesLike(homes, bedrooms);
  if (counted.length < FEWEST_FOR_A_RANGE) return null;
  const sorted = counted.map(({ rent }) => toCents(rent)).toSorted((a, b) => a - b);
  const at = (share: number) => {
    const place = (sorted.length - 1) * share;
    const [below = 0, above = below] = [sorted[Math.floor(place)], sorted[Math.ceil(place)]];
    return fromCents(Math.round((below + (above - below) * (place % 1)) / 500) * 500);
  };
  return { low: at(0.25), middle: at(0.5), high: at(0.75) };
}

export type RentVerdict = 'below' | 'inside' | 'above';

export function compareRent(rent: string, { low, high }: NonNullable<NearbyRents['range']>): RentVerdict {
  if (toCents(rent) < toCents(low)) return 'below';
  return toCents(rent) > toCents(high) ? 'above' : 'inside';
}

export interface RaiseMath {
  /** Negative when it's less than now. */
  perMonth: string;
  perYear: string;
  /** Of the rent now, with one decimal. */
  percent: number;
  /** How long the raise takes to make up for one empty month. Null when it isn't a raise. */
  monthsToEarnBack: number | null;
}

/** What a new rent changes, next to the month without rent that it could cost. */
export function raiseMath(now: string, next: string): RaiseMath {
  const [old, wanted] = [toCents(now), toCents(next)];
  const more = wanted - old;
  return {
    perMonth: fromCents(more),
    perYear: fromCents(more * 12),
    percent: Math.round((more / old) * 1000) / 10,
    monthsToEarnBack: more > 0 ? Math.ceil(old / more) : null,
  };
}

const FAST_DAYS = 21;
const SLOW_DAYS = 42;
const FEWEST_TO_TELL = 2;

function middleOf(homes: SimilarHome[]): string {
  const sorted = homes.map(({ rent }) => toCents(rent)).toSorted((a, b) => a - b);
  const half = (sorted.length - 1) / 2;
  const [below = 0, above = below] = [sorted[Math.floor(half)], sorted[Math.ceil(half)]];
  return fromCents(Math.round((below + above) / 200) * 100);
}

/**
 * What the homes asked that went fast, and those that didn't. Null when there are too few of either, or when it wasn't
 * the price.
 */
export function speedOf(homes: SimilarHome[]): { fast: string; slow: string } | null {
  const fast = homes.filter(({ isGone, days }) => isGone && days !== null && days <= FAST_DAYS);
  const slow = homes.filter(({ days }) => days !== null && days > SLOW_DAYS);
  if (fast.length < FEWEST_TO_TELL || slow.length < FEWEST_TO_TELL) return null;
  const speed = { fast: middleOf(fast), slow: middleOf(slow) };
  return toCents(speed.fast) < toCents(speed.slow) ? speed : null;
}

const LONGEST_SEARCH_DAYS = 365;

/** How long a home was up, or has been. Null past a year: such an ad stays up whether or not a home is empty. */
export function daysUp(
  home: { listedOn: string | null; goneOn: string | null },
  today: string,
): number | null {
  if (home.listedOn === null) return null;
  const days = Math.max(0, daysBetween(home.listedOn, home.goneOn ?? today));
  return days > LONGEST_SEARCH_DAYS ? null : days;
}
