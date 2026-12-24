import { readStreet, streetKey } from '../../src/shared/street.ts';
import type { CountyId, ParcelBuilding } from '../../src/shared/taxes.ts';

/** One home, as its appraisal district describes it. It never says who owns it. Values are whole dollars. */
export interface Parcel {
  account: string;
  address: string;
  city: string | null;
  zip: string | null;
  building: ParcelBuilding;
  neighborhood: string;
  class: string;
  livingArea: number;
  yearBuilt: number | null;
  landValue: number;
  buildingValue: number;
  marketValue: number;
  /** Lower than the market value when a cap holds it down. */
  appraisedValue: number;
  lastYearValue: number | null;
  isHomestead: boolean;
}

export interface Roll {
  county: CountyId;
  taxYear: number;
  stage: 'preliminary' | 'certified';
  /** The date of the district's own data. */
  asOf: string;
}

/** Starts the account number of every home that doesn't exist. No county uses it. */
export const MADE_UP = 'MU';

/** Enough to find it by address and to compare it with others. */
export function isUsable(parcel: Parcel): boolean {
  return (
    /^\d/.test(parcel.address) &&
    parcel.neighborhood !== '' &&
    parcel.livingArea > 0 &&
    parcel.marketValue > 0 &&
    parcel.buildingValue > 0
  );
}

/** Both districts repeat some homes, for example once for each owner. */
export function onePerAccount(parcels: Iterable<Parcel>): Parcel[] {
  const byAccount = new Map<string, Parcel>();
  for (const parcel of parcels) if (!byAccount.has(parcel.account)) byAccount.set(parcel.account, parcel);
  return [...byAccount.values()];
}

const ROWS_PER_STATEMENT = 400;
const STATEMENTS_PER_FILE = 5;
const ROWS_PER_DELETE = 50_000;
const DELETES = 12;

const COLUMNS =
  'county, account, tax_year, address, address_key, city, zip, building, neighborhood, class, living_area, year_built, land_value, building_value, market_value, appraised_value, last_year_value, is_homestead';

function literal(value: string | number | boolean | null): string {
  if (value === null) return 'NULL';
  if (typeof value === 'boolean') return value ? '1' : '0';
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) throw new Error(`Not a whole number: ${value}`);
    return String(value);
  }
  return `'${value.replace(/\p{Cc}/gu, ' ').replaceAll("'", "''")}'`;
}

function rowOf({ county, taxYear }: Roll, parcel: Parcel): string {
  const values = [
    county,
    parcel.account,
    taxYear,
    parcel.address,
    streetKey(readStreet(parcel.address)),
    parcel.city,
    parcel.zip,
    parcel.building,
    parcel.neighborhood,
    parcel.class,
    parcel.livingArea,
    parcel.yearBuilt,
    parcel.landValue,
    parcel.buildingValue,
    parcel.marketValue,
    parcel.appraisedValue,
    parcel.lastYearValue,
    parcel.isHomestead,
  ];
  return `(${values.map(literal).join(',')})`;
}

function chunksOf<Item>(items: Item[], size: number): Item[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, (i + 1) * size),
  );
}

export function insertParcels(roll: Roll, parcels: Parcel[]): string[] {
  return chunksOf(parcels, ROWS_PER_STATEMENT).map(
    (some) =>
      `INSERT OR REPLACE INTO parcels (${COLUMNS}) VALUES\n${some.map((parcel) => rowOf(roll, parcel)).join(',\n')};`,
  );
}

export function insertRoll(roll: Roll, loadedAt: Date, insert: 'INSERT' | 'INSERT OR IGNORE'): string {
  const values = [roll.county, roll.taxYear, roll.stage, roll.asOf, loadedAt.toISOString()].map(literal);
  return `${insert} INTO rolls (county, tax_year, stage, as_of, loaded_at) VALUES (${values.join(', ')});`;
}

/**
 * SQL that replaces one county's homes, in files small enough for the database to run one at a time.
 * The county's roll is removed first and written last, so nobody sees a county that is only half there.
 * Each old home stays until its new self takes its place. So after a load that stopped partway, the next one still has
 * something to compare with. `newestOldId` is the last home that was there before, or null to clear the county first.
 * Made-up homes stay, and come along to the new year.
 */
export function toSqlFiles(
  roll: Roll,
  parcels: Parcel[],
  loadedAt: Date,
  newestOldId: number | null = null,
): string[] {
  const county = literal(roll.county);
  const isOld = newestOldId === null ? '' : `AND id <= ${literal(newestOldId)}`;
  const clear = Array.from(
    { length: DELETES },
    () =>
      `DELETE FROM parcels WHERE id IN (
         SELECT id FROM parcels WHERE county = ${county} AND account NOT LIKE '${MADE_UP}%' ${isOld} LIMIT ${ROWS_PER_DELETE});`,
  );
  return [
    [`DELETE FROM rolls WHERE county = ${county};`, ...(newestOldId === null ? clear : [])].join('\n'),
    ...chunksOf(insertParcels(roll, parcels), STATEMENTS_PER_FILE).map((some) => some.join('\n')),
    [
      ...(newestOldId === null ? [] : clear),
      `UPDATE parcels SET tax_year = ${roll.taxYear} WHERE county = ${county} AND account LIKE '${MADE_UP}%';`,
      insertRoll(roll, loadedAt, 'INSERT'),
    ].join('\n'),
  ];
}
