import type { Offer } from './newest.ts';
import type { Parcel } from './parcel.ts';

/** What hardly changes about a home from one year to the next, and its value. */
export type KnownHome = Pick<Parcel, 'account' | 'address' | 'livingArea' | 'marketValue'>;

/** Of the homes in Williamson's final list for 2026, 99.6% are in its draft for 2027. */
const FEWEST_STILL_THERE = 0.8;
const FEWEST_ALIKE = 0.8;
/** No county's middle value has ever halved or doubled in a year. */
const [LOWEST_CHANGE, HIGHEST_CHANGE] = [0.5, 2];

const percent = (share: number): string => `${Math.round(share * 100)}%`;

function middleOf(numbers: number[]): number {
  return numbers.toSorted((a, b) => a - b)[Math.floor(numbers.length / 2)] ?? 1;
}

/**
 * A district can move a column without telling anyone, and every number would still be a number. So homes that are
 * loaded already have to look the same in the new file. Null when they do, or when there is nothing to compare with.
 */
export function whyNotTheSameHomes(before: readonly KnownHome[], now: Iterable<KnownHome>): string | null {
  if (before.length === 0) return null;
  const homes = new Map([...now].map((home) => [home.account, home]));
  const pairs = before.flatMap((was) => {
    const is = homes.get(was.account);
    return is ? [{ was, is }] : [];
  });
  const stillThere = pairs.length / before.length;
  if (stillThere < FEWEST_STILL_THERE) return `Only ${percent(stillThere)} of the homes are still in it.`;
  const shareOf = (isAlike: (pair: (typeof pairs)[number]) => boolean) =>
    pairs.filter(isAlike).length / pairs.length;
  const sameAddress = shareOf(({ was, is }) => was.address === is.address);
  if (sameAddress < FEWEST_ALIKE) return `Only ${percent(sameAddress)} of the homes have the same address.`;
  const sameSize = shareOf(({ was, is }) => was.livingArea === is.livingArea);
  if (sameSize < FEWEST_ALIKE) return `Only ${percent(sameSize)} of the homes have the same size.`;
  const change = middleOf(pairs.map(({ was, is }) => is.marketValue / was.marketValue));
  const isLikely = change > LOWEST_CHANGE && change < HIGHEST_CHANGE;
  return isLikely ? null : `The middle value is ${change.toFixed(1)} times what it was.`;
}

export type LoadedHome = KnownHome & Pick<Parcel, 'lastYearValue'> & { taxYear: number };

export interface LoadedCounty {
  /** Null when a load stopped partway. Then some homes are from the old list, and some from the new one. */
  roll: Offer | null;
  homes: readonly LoadedHome[];
  newestId: number;
}

/** Fills in last year's value from what is loaded, because neither district puts it next to the new one. */
export function withLastYear(
  parcels: readonly Parcel[],
  { taxYear }: Offer,
  { roll, homes }: Pick<LoadedCounty, 'roll' | 'homes'>,
): Parcel[] {
  // After a load that stopped, the old list was almost surely a final one, because those stay for most of a year.
  const isFinal = roll === null || roll.stage === 'certified';
  const valueBefore = (home: LoadedHome): number | null => {
    if (home.taxYear === taxYear) return home.lastYearValue;
    return home.taxYear === taxYear - 1 && isFinal ? home.marketValue : null;
  };
  const lastYearOf = new Map(homes.map((home) => [home.account, valueBefore(home)]));
  return parcels.map((parcel) => ({
    ...parcel,
    lastYearValue: parcel.lastYearValue ?? lastYearOf.get(parcel.account) ?? null,
  }));
}
