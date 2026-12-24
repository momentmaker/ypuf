import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { pipeline } from 'node:stream/promises';
import type { ParcelBuilding } from '../../src/shared/taxes.ts';
import type { Offer } from './newest.ts';
import { isUsable, onePerAccount, type Parcel, type Roll } from './parcel.ts';

/**
 * Where each field sits in a line, from the district's own layout file (Legacy 8.0.33). Counted from 1. Every one of
 * them is where it was in 8.0.25, from 2021. The versions between them only added fields at the end.
 */
type Field = readonly [start: number, end: number];

const DOWNLOADS = 'https://traviscad.org/publicinformation';
/** Such as "2026 Preliminary Appraisal Roll Export" and "2025 Certified Export (July)", but not "Special Export". */
const EXPORT_NAME = /^(\d{4}) (Preliminary|Certified)(?: Appraisal)?(?: Roll)? Export\b/;

const LAYOUT = /^8\.0\.0\.\d+$/;
const HEADER = { runDate: [1, 10], year: [57, 60], layout: [175, 184] } satisfies Record<string, Field>;
const PROPERTY = {
  account: [1, 12],
  type: [13, 17],
  direction: [1040, 1049],
  street: [1050, 1099],
  suffix: [1100, 1109],
  city: [1110, 1139],
  zip: [1140, 1149],
  neighborhood: [1686, 1695],
  landHomesite: [1796, 1810],
  landOther: [1811, 1825],
  buildingHomesite: [1826, 1840],
  buildingOther: [1841, 1855],
  assessed: [1946, 1960],
  homestead: [2609, 2609],
  buildingCode: [2732, 2741],
  market: [4214, 4227],
  number: [4460, 4474],
  unit: [4475, 4479],
} satisfies Record<string, Field>;
const IMPROVEMENT = { account: [1, 12], type: [29, 38] } satisfies Record<string, Field>;
const DETAIL = {
  account: [1, 12],
  type: [41, 50],
  class: [76, 85],
  yearBuilt: [86, 89],
  area: [94, 108],
} satisfies Record<string, Field>;

/** The district's codes, as its STATE_CD.TXT explains them. */
const BUILDING_OF_CODE: Record<string, ParcelBuilding> = {
  A1: 'house',
  A2: 'manufactured',
  A4: 'condo',
  B1: 'apartments',
  B2: 'duplex',
  B3: 'triplex',
  B4: 'fourplex',
  E1: 'rural',
};
const TOWNHOUSE = '16';
/** Every floor that people live on. Together they match the district's heated area for 97% of homes. */
const FLOORS = new Set(['1ST', '2ND', '3RD', '4TH', '5TH', '1/2', 'ADDL', 'FBSMT']);

const read = (line: string, [start, end]: Field): string => line.slice(start - 1, end).trim();

function readNumber(line: string, field: Field): number {
  const text = read(line, field);
  const value = Number(text);
  if (Number.isNaN(value)) throw new Error(`Expected a number at ${field.join('-')}, but found "${text}"`);
  return value;
}

export interface Floors {
  livingArea: number;
  largest: number;
  class: string;
  yearBuilt: number | null;
}

export function readHeader(line: string, stage: Roll['stage']): Roll {
  const layout = read(line, HEADER.layout);
  if (!LAYOUT.test(layout)) {
    throw new Error(`This export uses layout ${layout}, but ypuf reads 8.0. Check the new layout first.`);
  }
  const [month, day, year] = read(line, HEADER.runDate).split('/');
  return { county: 'travis', taxYear: readNumber(line, HEADER.year), stage, asOf: `${year}-${month}-${day}` };
}

export function isTownhouse(improvementLine: string): boolean {
  return read(improvementLine, IMPROVEMENT.type) === TOWNHOUSE;
}

export const accountOf = (line: string): string => String(Number(read(line, PROPERTY.account)));

/** Adds one line about a building to what is known about its home. Only floors count. */
export function addFloor(known: Floors | undefined, line: string): Floors | undefined {
  if (!FLOORS.has(read(line, DETAIL.type))) return known;
  const area = readNumber(line, DETAIL.area);
  const livingArea = (known?.livingArea ?? 0) + area;
  if (known && area <= known.largest) return { ...known, livingArea };
  return {
    livingArea,
    largest: area,
    class: read(line, DETAIL.class),
    yearBuilt: readNumber(line, DETAIL.yearBuilt) || null,
  };
}

/** Null for anything that isn't a home. Reads none of the fields about owners. */
export function readProperty(line: string, floors: Floors | undefined, isTownhome: boolean): Parcel | null {
  const building = BUILDING_OF_CODE[read(line, PROPERTY.buildingCode)];
  if (read(line, PROPERTY.type) !== 'R' || !building || !floors) return null;
  const { number, direction, street, suffix, unit } = PROPERTY;
  const unitName = read(line, unit);
  const parcel: Parcel = {
    account: accountOf(line),
    address: [
      ...[number, direction, street, suffix].map((field) => read(line, field)),
      unitName && `# ${unitName}`,
    ]
      .filter(Boolean)
      .join(' '),
    city: read(line, PROPERTY.city) || null,
    zip: read(line, PROPERTY.zip).slice(0, 5) || null,
    building: isTownhome && (building === 'house' || building === 'condo') ? 'townhouse' : building,
    neighborhood: read(line, PROPERTY.neighborhood),
    class: floors.class,
    livingArea: Math.round(floors.livingArea),
    yearBuilt: floors.yearBuilt,
    landValue: readNumber(line, PROPERTY.landHomesite) + readNumber(line, PROPERTY.landOther),
    buildingValue: readNumber(line, PROPERTY.buildingHomesite) + readNumber(line, PROPERTY.buildingOther),
    marketValue: readNumber(line, PROPERTY.market),
    appraisedValue: readNumber(line, PROPERTY.assessed),
    lastYearValue: null,
    isHomestead: read(line, PROPERTY.homestead) === 'T',
  };
  return isUsable(parcel) ? parcel : null;
}

/** The files inside are up to 5 GB, so they are read as they are unzipped. */
async function* linesOf(zip: string, name: string): AsyncGenerator<string> {
  const unzip = spawn('unzip', ['-p', zip, name], { stdio: ['ignore', 'pipe', 'inherit'] });
  const finished = new Promise<number | null>((resolve, reject) => {
    unzip.on('error', reject);
    unzip.on('close', resolve);
  });
  unzip.stdout.setEncoding('latin1');
  yield* createInterface({ input: unzip.stdout, crlfDelay: Number.POSITIVE_INFINITY });
  const code = await finished;
  if (code !== 0) throw new Error(`Could not read ${name} from ${zip}`);
}

export async function readTravis(
  zip: string,
  stage: Roll['stage'],
): Promise<{ roll: Roll; parcels: Parcel[] }> {
  let roll: Roll | null = null;
  for await (const line of linesOf(zip, 'APPR_HDR.TXT')) roll ??= readHeader(line, stage);
  if (!roll) throw new Error(`${zip} has no header`);

  const townhomes = new Set<string>();
  for await (const line of linesOf(zip, 'IMP_INFO.TXT')) {
    if (isTownhouse(line)) townhomes.add(accountOf(line));
  }
  const floors = new Map<string, Floors>();
  for await (const line of linesOf(zip, 'IMP_DET.TXT')) {
    const account = accountOf(line);
    const known = addFloor(floors.get(account), line);
    if (known) floors.set(account, known);
  }
  const parcels: Parcel[] = [];
  for await (const line of linesOf(zip, 'PROP.TXT')) {
    const account = accountOf(line);
    const parcel = readProperty(line, floors.get(account), townhomes.has(account));
    if (parcel) parcels.push(parcel);
  }
  return { roll, parcels: onePerAccount(parcels) };
}

export interface TravisExport extends Offer {
  url: string;
}

/** The files that the district's own page links to, by what it calls them. */
export function readExports(page: string, address: string): TravisExport[] {
  const site = new URL(address).hostname;
  const found = [...page.matchAll(/<a\b[^>]*\bhref="([^"]+)"[^>]*>(.*?)<\/a>/gs)].flatMap(
    ([, href = '', label = '']): TravisExport[] => {
      const name = label
        .replace(/<[^>]*>|\s+/g, ' ')
        .replace(/ +/g, ' ')
        .trim();
      const [, year, stage] = EXPORT_NAME.exec(name) ?? [];
      const url = new URL(href.replaceAll('&amp;', '&'), address);
      if (!year || url.hostname !== site) return [];
      return [
        { taxYear: Number(year), stage: stage === 'Certified' ? 'certified' : 'preliminary', url: url.href },
      ];
    },
  );
  if (found.length === 0) {
    throw new Error(
      `${address} has no values that ypuf knows. The district may have changed the names of its files.`,
    );
  }
  return found;
}

export async function offersOfTravis(): Promise<TravisExport[]> {
  const response = await fetch(DOWNLOADS);
  if (!response.ok) throw new Error(`${DOWNLOADS} answered ${response.status}`);
  return readExports(await response.text(), DOWNLOADS);
}

export async function downloadTravis(url: string, to: string): Promise<void> {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`${url} answered ${response.status}`);
  await pipeline(response.body, createWriteStream(to));
}
