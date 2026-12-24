import type { Building } from '../../shared/buildings.ts';
import type { House, HouseStyle, Trees } from '../../shared/house.ts';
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
  none: 'No trees',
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

/** A house nobody has described yet. The same property always gets the same one. */
export function guessHouse(type: Building | PropertyKind, id: string): House {
  const seed = [...id].reduce((sum, character) => (sum * 31 + character.charCodeAt(0)) >>> 0, 7);
  return {
    style: pick(LIKELY_STYLES[type], seed),
    walls: pick(WALL_PAINTS, seed >>> 3).color,
    roof: pick(ROOF_PAINTS, seed >>> 7).color,
    door: pick(DOOR_PAINTS, seed >>> 11).color,
    trees: pick(['oak', 'oak', 'cypress'] as const, seed >>> 15),
  };
}
