import type { PropertyKind } from './records.ts';

interface BuildingFacts {
  label: string;
  kind: PropertyKind;
  /** How many rentals it usually has. 1 means the whole place is one rental. */
  usualUnits: number;
}

export const BUILDINGS = {
  house: { label: 'House', kind: 'single_family', usualUnits: 1 },
  townhouse: { label: 'Townhouse', kind: 'single_family', usualUnits: 1 },
  condo: { label: 'Condo', kind: 'single_family', usualUnits: 1 },
  manufactured: { label: 'Manufactured home', kind: 'single_family', usualUnits: 1 },
  duplex: { label: 'Duplex', kind: 'multi_family', usualUnits: 2 },
  triplex: { label: 'Triplex', kind: 'multi_family', usualUnits: 3 },
  fourplex: { label: 'Fourplex', kind: 'multi_family', usualUnits: 4 },
  apartments: { label: 'Apartment building', kind: 'multi_family', usualUnits: 6 },
} as const satisfies Record<string, BuildingFacts>;

export type Building = keyof typeof BUILDINGS;

export const BUILDING_IDS = Object.keys(BUILDINGS) as [Building, ...Building[]];

export const KIND_NAMES: Record<PropertyKind, string> = {
  single_family: 'House',
  multi_family: 'Several units',
  short_term: 'Short-term rental',
  commercial: 'Shop or office',
  land: 'Land',
  other: 'Something else',
};

/** What people call the place, such as "Townhouse", or its kind when nobody said. */
export function placeType({ building, kind }: { building: Building | null; kind: PropertyKind }): string {
  return building === null ? KIND_NAMES[kind] : BUILDINGS[building].label;
}

/** Names a unit the way people say it: "Unit B", but "Garage apartment" as it is. */
export function unitWords(name: string): string {
  return /^[\p{L}\d-]{1,4}$/u.test(name) ? `Unit ${name}` : name;
}

/** Letters for a small building, numbers for a bigger one. */
export function usualUnitNames(count: number): string[] {
  return Array.from({ length: count }, (_, i) =>
    count <= 4 ? String.fromCharCode('A'.charCodeAt(0) + i) : String(i + 1),
  );
}
