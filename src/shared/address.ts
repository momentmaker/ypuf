interface Address {
  street: string;
  zip: string;
}

/** The short forms the post office uses. */
const SHORT_FORMS: Record<string, string> = {
  avenue: 'ave',
  boulevard: 'blvd',
  circle: 'cir',
  court: 'ct',
  cove: 'cv',
  drive: 'dr',
  highway: 'hwy',
  lane: 'ln',
  loop: 'lp',
  parkway: 'pkwy',
  place: 'pl',
  road: 'rd',
  square: 'sq',
  street: 'st',
  terrace: 'ter',
  trail: 'trl',
  north: 'n',
  south: 's',
  east: 'e',
  west: 'w',
  northeast: 'ne',
  northwest: 'nw',
  southeast: 'se',
  southwest: 'sw',
  apartment: 'unit',
  apt: 'unit',
  suite: 'unit',
  ste: 'unit',
};

function shorten(street: string): string {
  return street
    .toLowerCase()
    .replaceAll('#', ' unit ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .map((word) => SHORT_FORMS[word] ?? word)
    .join(' ')
    .replace(/(unit )+/g, 'unit ');
}

/** True when two addresses differ only in how they are written. */
export function isSameAddress(one: Address, other: Address): boolean {
  return one.zip.slice(0, 5) === other.zip.slice(0, 5) && shorten(one.street) === shorten(other.street);
}

const withoutUnit = (short: string) => short.replace(/ unit .*$/, '');

/** The one home that an address on a piece of paper is for. Those often leave out the ZIP code or the unit. */
export function homeAt<Home extends Address>(
  written: { street: string; zip: string | null },
  homes: readonly Home[],
): Home | undefined {
  const street = shorten(written.street);
  const building = withoutUnit(street);
  const isInZip = ({ zip }: Home) => written.zip === null || zip.slice(0, 5) === written.zip.slice(0, 5);
  const possible = homes
    .filter(isInZip)
    .map((home) => ({ home, short: shorten(home.street) }))
    .filter(({ short }) => withoutUnit(short) === building);
  const same = possible.filter(({ short }) => short === street);
  const unclear = possible.filter(({ short }) => short === building || street === building);
  const [only, ...others] = same.length > 0 ? same : unclear;
  return others.length === 0 ? only?.home : undefined;
}
