import type { Building } from '../../shared/buildings.ts';
import type { House, HouseStyle, SidingKind, Trees } from '../../shared/house.ts';
import type { PropertyKind } from '../../shared/records.ts';

export interface Paint {
  name: string;
  color: string;
}

export const WALL_PAINTS: Paint[] = [
  { name: 'White', color: '#f4f0e6' },
  { name: 'Cream', color: '#e2cfa8' },
  { name: 'Limestone', color: '#cdbf9f' },
  { name: 'Tan brick', color: '#c49a72' },
  { name: 'Red brick', color: '#b5654a' },
  { name: 'Dark brick', color: '#8a4b3c' },
  { name: 'Pink', color: '#d98d78' },
  { name: 'Yellow', color: '#e8cb7a' },
  { name: 'Sage', color: '#9fba9a' },
  { name: 'Blue', color: '#8fabc0' },
  { name: 'Gray', color: '#a9adb0' },
  { name: 'Charcoal', color: '#5b6068' },
];

export const ROOF_PAINTS: Paint[] = [
  { name: 'Brown', color: '#75594c' },
  { name: 'Dark brown', color: '#4b423d' },
  { name: 'Slate', color: '#4a5868' },
  { name: 'Gray', color: '#7d8086' },
  { name: 'Red tile', color: '#a9553b' },
  { name: 'Green', color: '#4f6b5c' },
  { name: 'Silver metal', color: '#b4bcc2' },
];

export const DOOR_PAINTS: Paint[] = [
  { name: 'Teal', color: '#2f7f86' },
  { name: 'Red', color: '#c5533c' },
  { name: 'Yellow', color: '#e0a63a' },
  { name: 'Navy', color: '#28333f' },
  { name: 'Green', color: '#3f6f5f' },
  { name: 'Wood', color: '#8a5a35' },
  { name: 'White', color: '#f3efe6' },
];

export const STYLE_NAMES: Record<HouseStyle, string> = {
  ranch: 'Ranch',
  two_story: 'Two-story',
  farmhouse: 'Farmhouse',
  bungalow: 'Bungalow',
  cottage: 'Cottage',
  modern: 'Modern',
  duplex: 'Duplex',
  triplex: 'Triplex',
  fourplex: 'Fourplex',
  townhouse: 'Townhouse',
  apartments: 'Apartments',
  shop: 'Shop',
  land: 'Land',
};

export const TREE_NAMES: Record<Trees, string> = {
  oak: 'Oak',
  cypress: 'Cypress',
  pine: 'Pine',
  palm: 'Palm',
  crape_myrtle: 'Crape myrtle',
  agave: 'Agave',
  none: 'No trees',
};

export const SIDING_NAMES: Record<SidingKind, string> = {
  boards: 'Boards',
  brick: 'Brick',
  stone: 'Stone',
  smooth: 'Stucco',
};

const LIKELY_STYLES: Record<Building | PropertyKind, HouseStyle[]> = {
  house: ['two_story', 'ranch', 'bungalow', 'farmhouse', 'cottage'],
  townhouse: ['townhouse'],
  condo: ['apartments'],
  manufactured: ['ranch'],
  duplex: ['duplex'],
  triplex: ['triplex'],
  fourplex: ['fourplex'],
  apartments: ['apartments'],
  single_family: ['two_story', 'ranch', 'bungalow', 'farmhouse', 'cottage'],
  multi_family: ['duplex'],
  short_term: ['cottage', 'modern'],
  commercial: ['shop'],
  land: ['land'],
  other: ['ranch'],
};

function pick<T>(options: readonly T[], seed: number): T {
  const option = options[seed % options.length];
  if (option === undefined) throw new Error('There is nothing to pick from');
  return option;
}

/** What a county knows about a home. */
export interface HomeFacts {
  yearBuilt: number | null;
  squareFeet: number;
}

interface Era {
  until: number;
  styles: (squareFeet: number) => HouseStyle[];
  sidings: SidingKind[];
  walls: string[];
}

/** What houses around Austin looked like when they were built. */
const ERAS: Era[] = [
  {
    until: 1946,
    styles: () => ['bungalow', 'cottage'],
    sidings: ['boards'],
    walls: ['White', 'Yellow', 'Sage', 'Blue', 'Gray'],
  },
  {
    until: 1980,
    styles: () => ['ranch'],
    sidings: ['brick'],
    walls: ['Tan brick', 'Red brick', 'Limestone', 'Dark brick'],
  },
  {
    until: 2012,
    styles: (squareFeet) => (squareFeet < 1700 ? ['ranch', 'cottage'] : ['two_story']),
    sidings: ['brick', 'stone'],
    walls: ['Limestone', 'Tan brick', 'Cream', 'Red brick'],
  },
  {
    until: Number.POSITIVE_INFINITY,
    styles: (squareFeet) =>
      squareFeet < 1500 ? ['modern', 'farmhouse'] : ['farmhouse', 'modern', 'two_story'],
    sidings: ['boards', 'smooth', 'stone'],
    walls: ['White', 'Cream', 'Gray', 'Limestone', 'Charcoal'],
  },
];

const paintNamed = (names: string[]) => WALL_PAINTS.filter(({ name }) => names.includes(name));

/** A house nobody has described yet. The same property always gets the same one. */
export function guessHouse(type: Building | PropertyKind, id: string, facts?: HomeFacts): House {
  const seed = [...id].reduce((sum, character) => (sum * 31 + character.charCodeAt(0)) >>> 0, 7);
  const { yearBuilt = null, squareFeet = 0 } = facts ?? {};
  const isHouse = LIKELY_STYLES[type].length > 2;
  const era = isHouse && yearBuilt !== null ? ERAS.find(({ until }) => yearBuilt < until) : undefined;
  return {
    style: pick(era?.styles(squareFeet) ?? LIKELY_STYLES[type], seed),
    walls: pick(era ? paintNamed(era.walls) : WALL_PAINTS, seed >>> 3).color,
    ...(era && { siding: pick(era.sidings, seed >>> 5) }),
    roof: pick(ROOF_PAINTS, seed >>> 7).color,
    door: pick(DOOR_PAINTS, seed >>> 11).color,
    trees: pick(['oak', 'oak', 'cypress'] as const, seed >>> 15),
  };
}
