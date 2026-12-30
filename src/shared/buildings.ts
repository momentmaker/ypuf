import type { PropertyKind } from './records.ts';
import { isEnglish, known, t } from './translate.ts';

interface BuildingFacts {
  label: string;
  kind: PropertyKind;
  /** How many rentals it usually has. 1 means the whole place is one rental. */
  usualUnits: number;
}

export const BUILDINGS = {
  house: { label: t`House`, kind: 'single_family', usualUnits: 1 },
  townhouse: { label: t`Townhouse`, kind: 'single_family', usualUnits: 1 },
  condo: { label: t`Condo`, kind: 'single_family', usualUnits: 1 },
  manufactured: { label: t`Manufactured home`, kind: 'single_family', usualUnits: 1 },
  duplex: { label: t`Duplex`, kind: 'multi_family', usualUnits: 2 },
  triplex: { label: t`Triplex`, kind: 'multi_family', usualUnits: 3 },
  fourplex: { label: t`Fourplex`, kind: 'multi_family', usualUnits: 4 },
  apartments: { label: t`Apartment building`, kind: 'multi_family', usualUnits: 6 },
} as const satisfies Record<string, BuildingFacts>;

export type Building = keyof typeof BUILDINGS;

export const BUILDING_IDS = Object.keys(BUILDINGS) as [Building, ...Building[]];

export const KIND_NAMES: Record<PropertyKind, string> = {
  single_family: t`House`,
  multi_family: t`Several units`,
  short_term: t`Short-term rental`,
  commercial: t`Shop or office`,
  land: t`Land`,
  other: t`Something else`,
};

/** What people call the place, such as "Townhouse", or its kind when nobody said. */
export function placeType({ building, kind }: { building: Building | null; kind: PropertyKind }): string {
  return building === null ? KIND_NAMES[kind] : BUILDINGS[building].label;
}

/** Names a unit the way people say it: "Unit B", but "Garage apartment" as it is. */
export function unitWords(name: string): string {
  return /^[\p{L}\d-]{1,4}$/u.test(name) ? t`Unit ${name}` : name;
}

/** Letters for a small building, numbers for a bigger one. */
export function usualUnitNames(count: number): string[] {
  return Array.from({ length: count }, (_, i) =>
    count <= 4 ? String.fromCharCode('A'.charCodeAt(0) + i) : String(i + 1),
  );
}

const UNIT_AT_END = /, Unit ([\w-]+)$/;

/** A place from the server, such as "Oakline house, Unit B". Its name is the owner's, so only the unit is translated. */
export const placeWords = (place: string): string =>
  isEnglish() ? place : place.replace(UNIT_AT_END, (_, unit: string) => ` ${unitWords(unit)}`);

/** What needs a repair, such as "There’s no hot water, Unit B". A tenant may have tapped it, or somebody typed it. */
export function troubleWords(title: string): string {
  const unit = UNIT_AT_END.exec(title)?.[1];
  const trouble = known(title.replace(UNIT_AT_END, ''));
  return unit === undefined ? trouble : [trouble, unitWords(unit)].join(t`, `);
}
