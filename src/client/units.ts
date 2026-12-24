import { BUILDINGS, type Building, usualUnitNames } from '../shared/buildings.ts';
import type { Unit } from '../shared/records.ts';

/** A unit as it is being typed. Empty text means not filled in yet. */
export interface TypedUnit {
  /** Stays the same while the person types a name. */
  key: string;
  unitId: string | null;
  name: string;
  bedrooms: string;
  bathrooms: string;
  squareFeet: string;
}

const text = (value: number | null) => (value === null ? '' : String(value));

export function typedUnit(unit: Unit): TypedUnit {
  return {
    key: unit.id,
    unitId: unit.id,
    name: unit.name,
    bedrooms: text(unit.bedrooms),
    bathrooms: text(unit.bathrooms),
    squareFeet: text(unit.squareFeet),
  };
}

export function emptyUnit(name: string): TypedUnit {
  return { key: crypto.randomUUID(), unitId: null, name, bedrooms: '', bathrooms: '', squareFeet: '' };
}

/** Changes the number of units to what the building usually has, and keeps what was typed. */
export function unitsFor(building: Building | null, typed: TypedUnit[]): TypedUnit[] {
  const count = building === null ? 1 : BUILDINGS[building].usualUnits;
  if (count === 1) return [];
  return usualUnitNames(count).map((name, i) => typed[i] ?? emptyUnit(name));
}

export function nextUnitName(typed: { name: string }[]): string {
  const taken = new Set(typed.map(({ name }) => name.trim().toLowerCase()));
  const isLettered = typed.every(({ name }) => /^[a-z]?$/i.test(name.trim()));
  const names = isLettered
    ? Array.from({ length: 26 }, (_, i) => String.fromCharCode('A'.charCodeAt(0) + i))
    : [];
  return (
    names.find((name) => !taken.has(name.toLowerCase())) ??
    String(Array.from({ length: taken.size + 1 }, (_, i) => i + 1).find((n) => !taken.has(String(n))))
  );
}

const numberOrNull = (typed: string) => (typed.trim() === '' ? null : Number(typed));

export function unitFields({ name, bedrooms, bathrooms, squareFeet }: TypedUnit) {
  return {
    name: name.trim(),
    bedrooms: numberOrNull(bedrooms),
    bathrooms: numberOrNull(bathrooms),
    squareFeet: numberOrNull(squareFeet),
  };
}
