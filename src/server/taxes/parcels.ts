import { readStreet, streetKey } from '../../shared/street.ts';
import type { CountyHome, CountyId, CountyRoll } from '../../shared/taxes.ts';
import { WIDEST } from './compare.ts';

export interface CountyKey {
  county: CountyId;
  account: string;
}

export interface Address {
  street: string;
  zip: string;
}

const HOME_COLUMNS = `
  parcels.county, parcels.account, parcels.tax_year AS taxYear, parcels.address, parcels.city, parcels.zip,
  parcels.building, parcels.neighborhood, parcels.class, parcels.living_area AS livingArea,
  parcels.year_built AS yearBuilt, parcels.land_value AS landValue, parcels.building_value AS buildingValue,
  parcels.market_value AS marketValue, parcels.appraised_value AS appraisedValue,
  parcels.last_year_value AS lastYearValue`;

export async function loadRolls(counties: D1Database): Promise<CountyRoll[]> {
  const { results } = await counties
    .prepare(
      'SELECT county, tax_year AS taxYear, stage, as_of AS asOf, loaded_at AS loadedAt FROM rolls ORDER BY county',
    )
    .all<CountyRoll>();
  return results;
}

/** A county without a roll is being loaded, and has homes from two years. The plus keeps the index that `rule` needs. */
const IS_COMPLETE = '+parcels.county IN (SELECT county FROM rolls)';

/** Runs one search for each thing asked for, all in one query. Gives back a list of homes for each, in order. */
async function searchForEach(
  counties: D1Database,
  asked: readonly object[],
  rule: string,
): Promise<CountyHome[][]> {
  if (asked.length === 0) return [];
  const { results } = await counties
    .prepare(
      `SELECT asked.key AS position, ${HOME_COLUMNS} FROM json_each(?) AS asked CROSS JOIN parcels ON ${rule}
       WHERE ${IS_COMPLETE} ORDER BY parcels.id`,
    )
    .bind(JSON.stringify(asked))
    .all<CountyHome & { position: number }>();
  const found = asked.map((): CountyHome[] => []);
  for (const { position, ...home } of results) found[position]?.push(home);
  return found;
}

export function findByAccount(counties: D1Database, keys: readonly CountyKey[]): Promise<CountyHome[][]> {
  return searchForEach(
    counties,
    keys,
    `parcels.county = asked.value ->> 'county' AND parcels.account = asked.value ->> 'account'`,
  );
}

/** Homes with the same house number that are on the same street, or at least in the same ZIP code. */
export function findCandidates(counties: D1Database, addresses: readonly Address[]): Promise<CountyHome[][]> {
  const asked = addresses.map(({ street, zip }) => {
    const parts = readStreet(street);
    return { number: parts.number, key: streetKey(parts), zip: zip.slice(0, 5) };
  });
  return searchForEach(
    counties,
    asked,
    `asked.value ->> 'number' <> ''
       AND parcels.address_key >= (asked.value ->> 'number') || ' '
       AND parcels.address_key < (asked.value ->> 'number') || '!'
       AND (parcels.address_key = asked.value ->> 'key' OR parcels.zip = asked.value ->> 'zip')`,
  );
}

/** Every home that `compare` could want to look at. */
export function findNeighbors(counties: D1Database, homes: readonly CountyHome[]): Promise<CountyHome[][]> {
  const asked = homes.map((home) => ({
    county: home.county,
    neighborhood: home.neighborhood,
    building: home.building,
    class: home.class,
    smallest: Math.floor(home.livingArea * (1 - WIDEST.sizePercent / 100)),
    largest: Math.ceil(home.livingArea * (1 + WIDEST.sizePercent / 100)),
    oldest: (home.yearBuilt ?? 0) - WIDEST.years,
    newest: (home.yearBuilt ?? 0) + WIDEST.years,
  }));
  return searchForEach(
    counties,
    asked,
    `parcels.county = asked.value ->> 'county' AND parcels.neighborhood = asked.value ->> 'neighborhood'
       AND parcels.building = asked.value ->> 'building' AND parcels.class = asked.value ->> 'class'
       AND parcels.living_area BETWEEN asked.value ->> 'smallest' AND asked.value ->> 'largest'
       AND parcels.year_built BETWEEN asked.value ->> 'oldest' AND asked.value ->> 'newest'`,
  );
}

export async function homesteadsAmong(
  counties: D1Database,
  keys: readonly CountyKey[],
): Promise<ReadonlySet<string>> {
  const { results } = await counties
    .prepare(
      `SELECT parcels.county, parcels.account FROM json_each(?) AS asked CROSS JOIN parcels
       ON parcels.county = asked.value ->> 'county' AND parcels.account = asked.value ->> 'account'
       WHERE parcels.is_homestead = 1`,
    )
    .bind(JSON.stringify(keys))
    .all<CountyKey>();
  return new Set(results.map(keyOf));
}

export const keyOf = ({ county, account }: CountyKey): string => `${county} ${account}`;
