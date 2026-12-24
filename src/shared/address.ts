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
