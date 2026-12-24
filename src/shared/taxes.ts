import { BUILDINGS, type Building } from './buildings.ts';

export const COUNTIES = {
  travis: { name: 'Travis', district: 'Travis Central Appraisal District' },
  williamson: { name: 'Williamson', district: 'Williamson Central Appraisal District' },
} as const satisfies Record<string, { name: string; district: string }>;

export type CountyId = keyof typeof COUNTIES;

export const COUNTY_IDS = Object.keys(COUNTIES) as [CountyId, ...CountyId[]];

/** Kinds of building that appraisal districts keep apart. Homes are only compared with their own kind. */
export const PARCEL_BUILDINGS = {
  ...(Object.fromEntries(Object.entries(BUILDINGS).map(([id, { label }]) => [id, label])) as Record<
    Building,
    string
  >),
  /** Williamson doesn't tell triplexes and fourplexes apart. */
  three_or_more: 'Building with 3 or more units',
  rural: 'Home on rural land',
} as const;

export type ParcelBuilding = keyof typeof PARCEL_BUILDINGS;
