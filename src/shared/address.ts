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
  apto: 'unit',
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

/** Whether a whole address, with its city, is at this street and number, whichever unit it names. */
export function isOnPremises(address: string, street: string): boolean {
  return `${shorten(address)} `.startsWith(`${withoutUnit(shorten(street))} `);
}

const unitNamed = (written: string): string | undefined => / unit (.+)$/.exec(shorten(written))?.[1];

export const namesUnit = (written: string): boolean => unitNamed(written) !== undefined;

/** Which of a building's units an address names, such as the one called "B" in "118 Cedar Bend, Apt. B". */
export function unitIn<Unit extends { name: string }>(
  written: string,
  units: readonly Unit[],
): Unit | undefined {
  const named = unitNamed(written);
  return named === undefined
    ? undefined
    : units.find(({ name }) => shorten(name).replace(/^unit /, '') === named);
}

/** Leaves the street's own name alone, such as 100 Round Rock Ave. */
function withoutCity(short: string, city: string): string {
  const before = short.slice(0, Math.max(0, short.lastIndexOf(` ${shorten(city)}`)));
  return before.includes(' ') ? before : short;
}

/** The one home that an address on a piece of paper is for. Those often leave out the ZIP code or the unit. */
export function homeAt<Home extends Address & { city: string }>(
  written: { street: string; zip: string | null },
  homes: readonly Home[],
): Home | undefined {
  const { zip } = written;
  const street = shorten(written.street);
  const nearby = homes
    .filter((home) => zip === null || home.zip.slice(0, 5) === zip.slice(0, 5))
    .map((home) => ({ home, short: shorten(home.street), ways: [street, withoutCity(street, home.city)] }));
  const same = nearby.filter(({ short, ways }) => ways.includes(short));
  const withoutOneUnit = nearby.filter(({ short, ways }) =>
    ways.some((way) => withoutUnit(way) === short || way === withoutUnit(short)),
  );
  const [only, ...others] = same.length > 0 ? same : withoutOneUnit;
  return others.length === 0 ? only?.home : undefined;
}
