export const HOUSE_STYLES = [
  'ranch',
  'two_story',
  'farmhouse',
  'bungalow',
  'cottage',
  'modern',
  'duplex',
  'triplex',
  'fourplex',
  'townhouse',
  'apartments',
  'shop',
  'land',
] as const;

export type HouseStyle = (typeof HOUSE_STYLES)[number];

export const TREES = ['oak', 'cypress', 'pine', 'palm', 'crape_myrtle', 'agave', 'none'] as const;

export type Trees = (typeof TREES)[number];

export const SIDINGS = ['boards', 'brick', 'stone', 'smooth'] as const;

export type SidingKind = (typeof SIDINGS)[number];

export const COLOR_PATTERN = /^#[0-9a-f]{6}$/;

/** How a property is drawn on the street. Colors are what they look like at noon. */
export interface House {
  style: HouseStyle;
  walls: string;
  roof: string;
  door: string;
  trees: Trees;
  /** What the walls are made of. Boards when nobody said. */
  siding?: SidingKind | undefined;
  /** A white picket fence. */
  hasFence?: boolean | undefined;
}
