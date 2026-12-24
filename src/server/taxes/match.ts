import { readStreet, type StreetParts, streetKey } from '../../shared/street.ts';
import type { CountyHome } from '../../shared/taxes.ts';

export type Match =
  { kind: 'matched'; home: CountyHome } | { kind: 'choose'; choices: CountyHome[] } | { kind: 'not_found' };

const MOST_CHOICES = 8;
/** 1 is the same name, and 0 has no two letters in common. */
const NEARLY_THE_SAME = 0.5;

/** A part that either side left out proves nothing. */
const disagree = (a: string, b: string): boolean => a !== '' && b !== '' && a !== b;

function couldBe(asked: StreetParts, home: CountyHome): boolean {
  const found = readStreet(home.address);
  return !(['direction', 'suffix', 'unit'] as const).some((part) => disagree(asked[part], found[part]));
}

function pairsOf(name: string): string[] {
  return Array.from({ length: Math.max(0, name.length - 1) }, (_, i) => name.slice(i, i + 2));
}

/** How alike two street names are, by the pairs of letters they share. Finds "Stanning" for "Staning". */
export function likeness(a: string, b: string): number {
  if (a === b) return 1;
  const [inA, inB] = [pairsOf(a), pairsOf(b)];
  if (inA.length === 0 || inB.length === 0) return 0;
  const left = [...inB];
  const shared = inA.filter((pair) => {
    const at = left.indexOf(pair);
    if (at >= 0) left.splice(at, 1);
    return at >= 0;
  });
  return (2 * shared.length) / (inA.length + inB.length);
}

/**
 * Finds a property among the county's homes. `candidates` have the same house number, and either the same street
 * name or the same ZIP code. It only says `matched` when nothing else could be meant.
 */
export function findHome(address: { street: string; zip: string }, candidates: CountyHome[]): Match {
  const asked = readStreet(address.street);
  const key = streetKey(asked);
  const zip = address.zip.slice(0, 5);
  const sameStreet = candidates.filter((home) => streetKey(readStreet(home.address)) === key);
  const possible = sameStreet.filter((home) => couldBe(asked, home));
  const nearby = possible.filter((home) => home.zip === zip);
  const [only] = nearby;
  if (only && nearby.length === 1) return { kind: 'matched', home: only };

  const best =
    [nearby, possible, sameStreet].find((homes) => homes.length > 0) ?? misspelled(asked, candidates);
  return best.length > 0 ? { kind: 'choose', choices: best.slice(0, MOST_CHOICES) } : { kind: 'not_found' };
}

function misspelled(asked: StreetParts, candidates: CountyHome[]): CountyHome[] {
  return candidates
    .map((home) => ({ home, score: likeness(asked.name, readStreet(home.address).name) }))
    .filter(({ score }) => score >= NEARLY_THE_SAME)
    .toSorted((a, b) => b.score - a.score || a.home.account.localeCompare(b.home.account))
    .map(({ home }) => home);
}
