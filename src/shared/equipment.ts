import type { JobId, Repair } from './repairs.ts';

interface Kind {
  /** In English, because it also goes to whoever fixes it. Pages show it with `known`. */
  label: string;
  /**
   * How many years most of them last, from InterNACHI's chart (nachi.org/life-expectancy.htm, read 2026-12-24). Null
   * when there is no good number.
   */
  lasts: readonly [from: number, to: number] | null;
  /** The kinds of repair that are always about one of these. */
  jobs: readonly JobId[];
  /** What people call it when it breaks. */
  words: RegExp;
  /** What could be about it, when they name nothing else. */
  hints?: RegExp;
}

const CLIMATE = ['ac_repair', 'ac_new'] as const satisfies JobId[];

/** What a house has in it. The order matters: “water heater” is looked for before “heater”. */
export const EQUIPMENT_KINDS = {
  water_heater: {
    label: 'Water heater',
    lasts: [6, 12],
    jobs: ['water_heater_repair', 'water_heater_new'],
    words: /water ?heater|hot water|热水/i,
  },
  tankless_heater: {
    label: 'Tankless water heater',
    lasts: null,
    jobs: ['water_heater_repair', 'water_heater_new'],
    words: /tankless|即热/i,
  },
  air_conditioner: {
    label: 'Air conditioner',
    lasts: [7, 15],
    jobs: CLIMATE,
    words: /\bac\b|\ba\/c\b|air ?condition|空调|冷气/i,
    hints: /\bcool(ing)?\b/i,
  },
  heat_pump: { label: 'Heat pump', lasts: [10, 15], jobs: CLIMATE, words: /heat ?pump|热泵/i },
  furnace: {
    label: 'Furnace',
    lasts: [15, 25],
    jobs: CLIMATE,
    words: /furnace|暖气|暖炉/i,
    hints: /\bheat(er|ing)?\b/i,
  },
  refrigerator: {
    label: 'Refrigerator',
    lasts: [9, 13],
    jobs: [],
    words: /fridge|refrigerator|freezer|冰箱/i,
  },
  range: {
    label: 'Stove',
    lasts: [13, 17],
    jobs: [],
    words: /\bstove|\boven|\brange\b|cooktop|炉灶|烤箱|灶/i,
  },
  dishwasher: { label: 'Dishwasher', lasts: [9, 9], jobs: [], words: /dish ?washer|洗碗/i },
  microwave: { label: 'Microwave', lasts: [9, 9], jobs: [], words: /microwave|微波炉/i },
  washer: {
    label: 'Washing machine',
    lasts: [5, 15],
    jobs: [],
    words: /\bwasher\b|washing machine|洗衣机/i,
  },
  dryer: { label: 'Dryer', lasts: [13, 13], jobs: [], words: /\bdryer\b|烘干机/i },
  disposal: { label: 'Garbage disposal', lasts: [12, 12], jobs: [], words: /disposal|垃圾处理/i },
  garage_opener: {
    label: 'Garage door opener',
    lasts: [10, 15],
    jobs: ['garage_door'],
    words: /garage door|\bopener\b|车库门/i,
  },
  water_softener: { label: 'Water softener', lasts: [20, 20], jobs: [], words: /softener|软水/i },
  /** Not how long they last but how long they may stay: NFPA says to replace them 10 years after they were made. */
  smoke_alarm: {
    label: 'Smoke alarms',
    lasts: [10, 10],
    jobs: [],
    words: /smoke|\balarms?\b|detector|烟雾|报警器/i,
  },
  roof: { label: 'Roof', lasts: [20, 30], jobs: ['roof_repair', 'roof_new'], words: /\broof|屋顶/i },
  other: { label: 'Something else', lasts: null, jobs: [], words: /(?!)/ },
} as const satisfies Record<string, Kind>;

export type EquipmentKind = keyof typeof EQUIPMENT_KINDS;

export const EQUIPMENT_KIND_IDS = Object.keys(EQUIPMENT_KINDS) as [EquipmentKind, ...EquipmentKind[]];

const kindOf = (kind: EquipmentKind): Kind => EQUIPMENT_KINDS[kind];

/** Something in a rental that breaks, wears out, or has a warranty. */
export interface Equipment {
  id: string;
  clusterId: string;
  propertyId: string;
  /** Null when it is for the whole place. */
  unitId: string | null;
  unit: string | null;
  kind: EquipmentKind;
  /** The owner's own word for it, such as "Garage fridge". */
  name: string | null;
  brand: string | null;
  model: string | null;
  serial: string | null;
  /** When it was made: "2014", or "2014-06" when the month is known. */
  madeOn: string | null;
  installedOn: string | null;
  warrantyUntil: string | null;
  /** The owner knows that the warranty ends soon. */
  isWarrantySeen: boolean;
  notes: string | null;
  /** A photo of its label, in the files of the property. */
  photoId: string | null;
  createdAt: string;
  updatedAt: string;
}

/** "2014", or "2014-06". */
export const MADE_ON = /^(19|20)\d\d(-(0[1-9]|1[0-2]))?$/;

/** What reading a label makes of it. It only fills in a form that a person checks. */
export interface LabelRead {
  problem: 'unreadable' | null;
  kind: EquipmentKind | null;
  brand: string | null;
  model: string | null;
  serial: string | null;
  madeOn: string | null;
  /** Hard to read, or a guess. */
  unsure: LabelField[];
}

export const LABEL_FIELDS = ['kind', 'brand', 'model', 'serial', 'madeOn'] as const;

export type LabelField = (typeof LABEL_FIELDS)[number];

/** What the owner calls it, or what it is. */
export const equipmentName = ({ kind, name }: Pick<Equipment, 'kind' | 'name'>): string =>
  name ?? kindOf(kind).label;

type Dates = Pick<Equipment, 'kind' | 'madeOn' | 'installedOn'>;

/** In whole years, since it was made, or since it was put in when nobody knows that. */
export function ageOf({ madeOn, installedOn }: Omit<Dates, 'kind'>, today: string): number | null {
  const since = madeOn ?? installedOn;
  if (since === null) return null;
  const years = Number(today.slice(0, 4)) - Number(since.slice(0, 4));
  const isBeforeItsDay = since.length > 4 && today.slice(5, since.length) < since.slice(5);
  return Math.max(0, isBeforeItsDay ? years - 1 : years);
}

export type Wear = 'fine' | 'getting_on' | 'old';

export function wearOf(one: Dates, today: string): Wear | null {
  const age = ageOf(one, today);
  const { lasts } = kindOf(one.kind);
  if (age === null || lasts === null) return null;
  if (age >= lasts[1]) return 'old';
  return age >= lasts[0] ? 'getting_on' : 'fine';
}

/** Smoke alarms that are past their date. That's about safety, so it lights the window. */
export const mustBeReplaced = (one: Dates, today: string): boolean =>
  one.kind === 'smoke_alarm' && wearOf(one, today) === 'old';

/** How long before a warranty ends the owner hears about it. */
export const WARRANTY_NOTICE_DAYS = 30;

type Warranty = Pick<Equipment, 'warrantyUntil'>;

export const isUnderWarranty = ({ warrantyUntil }: Warranty, today: string): boolean =>
  warrantyUntil !== null && warrantyUntil >= today;

export interface RepairDetail extends Repair {
  /** What it seems to be about, out of the house book. */
  things: Equipment[];
}

type Broken = Pick<Repair, 'title' | 'job' | 'unitId'>;

/** What people wrote about it wins over the kind of work, which can be about several things. */
function kindsIn({ title, job }: Broken): EquipmentKind[] {
  let rest = title;
  const named = EQUIPMENT_KIND_IDS.filter((kind) => {
    const { words } = kindOf(kind);
    const isThere = words.test(rest);
    rest = rest.replace(new RegExp(words, 'gi'), ' ');
    return isThere;
  });
  if (named.length > 0) return named;
  const hinted = EQUIPMENT_KIND_IDS.filter((kind) => kindOf(kind).hints?.test(title));
  if (hinted.length > 0) return hinted;
  return job === null ? [] : EQUIPMENT_KIND_IDS.filter((kind) => kindOf(kind).jobs.includes(job));
}

/** What a repair is about, out of what the house has. Nobody has to link them. */
export function thingsFor<One extends Pick<Equipment, 'kind' | 'unitId'>>(repair: Broken, all: One[]): One[] {
  const kinds = kindsIn(repair);
  return all.filter(
    ({ kind, unitId }) =>
      kinds.includes(kind) && (unitId === null || repair.unitId === null || unitId === repair.unitId),
  );
}
