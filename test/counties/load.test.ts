import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { type Parcel, type Roll, toSqlFiles } from '../../scripts/counties/parcel.ts';

const ROLL: Roll = { county: 'travis', taxYear: 2026, stage: 'certified', asOf: '2026-07-18' };
const PARCEL: Parcel = {
  account: '900001',
  address: "4242 W O'MADEUP LN",
  city: null,
  zip: '78799',
  building: 'house',
  neighborhood: 'Z100',
  class: 'WW5',
  livingArea: 1200,
  yearBuilt: null,
  landValue: 150_000,
  buildingValue: 250_000,
  marketValue: 400_000,
  appraisedValue: 380_000,
  lastYearValue: null,
  isHomestead: true,
};

const counties = (): D1Database => {
  if (!env.COUNTIES) throw new Error('The tests need the county database');
  return env.COUNTIES;
};

async function runFiles(files: string[]): Promise<void> {
  for (const file of files) {
    for (const statement of file.split(/;\n?/).filter(Boolean)) await counties().prepare(statement).run();
  }
}

const load = (roll: Roll, parcels: Parcel[], newestOldId: number | null = null): Promise<void> =>
  runFiles(toSqlFiles(roll, parcels, new Date('2026-12-24T00:00:00Z'), newestOldId));

const all = async (sql: string) => (await counties().prepare(sql).all()).results;

beforeEach(async () => {
  await counties().batch([
    counties().prepare('DELETE FROM parcels'),
    counties().prepare('DELETE FROM rolls'),
  ]);
});

describe('loading a county', () => {
  it('keeps every fact, and a key to find the address by', async () => {
    // #when
    await load(ROLL, [PARCEL]);
    // #then
    expect(await all('SELECT * FROM parcels')).toEqual([
      {
        id: expect.any(Number),
        county: 'travis',
        account: '900001',
        tax_year: 2026,
        address: "4242 W O'MADEUP LN",
        address_key: '4242 omadeup',
        city: null,
        zip: '78799',
        building: 'house',
        neighborhood: 'Z100',
        class: 'WW5',
        living_area: 1200,
        year_built: null,
        land_value: 150_000,
        building_value: 250_000,
        market_value: 400_000,
        appraised_value: 380_000,
        last_year_value: null,
        is_homestead: 1,
      },
    ]);
  });

  it('replaces the same county, and leaves the other one alone', async () => {
    // #given
    await load(ROLL, [PARCEL, { ...PARCEL, account: '900002' }]);
    await load({ ...ROLL, county: 'williamson' }, [PARCEL]);
    // #when
    await load({ ...ROLL, taxYear: 2027 }, [{ ...PARCEL, account: '900003' }]);
    // #then
    expect(await all('SELECT county, account FROM parcels ORDER BY county')).toEqual([
      { county: 'travis', account: '900003' },
      { county: 'williamson', account: '900001' },
    ]);
  });

  it('keeps made-up homes, and moves them to the new year', async () => {
    // #given
    await load(ROLL, [PARCEL, { ...PARCEL, account: 'MU100' }]);
    // #when
    await load({ ...ROLL, taxYear: 2027 }, [{ ...PARCEL, account: '900003' }]);
    // #then
    expect(await all('SELECT account, tax_year FROM parcels ORDER BY account')).toEqual([
      { account: '900003', tax_year: 2027 },
      { account: 'MU100', tax_year: 2027 },
    ]);
  });

  it('loads more homes than fit in one file', async () => {
    // #given
    const parcels = Array.from({ length: 2_500 }, (_, i) => ({ ...PARCEL, account: String(i + 1) }));
    // #when
    await load(ROLL, parcels);
    // #then
    expect(await all("SELECT count(*) AS homes FROM parcels WHERE county = 'travis'")).toEqual([
      { homes: 2_500 },
    ]);
  });

  describe('over homes that were read first', () => {
    const newestId = async () => Number((await all('SELECT max(id) AS id FROM parcels'))[0]?.id);

    it('takes each one’s place, and removes those that are gone', async () => {
      // #given
      await load(ROLL, [PARCEL, { ...PARCEL, account: '900002' }, { ...PARCEL, account: 'MU100' }]);
      // #when
      const now = [
        { ...PARCEL, marketValue: 440_000 },
        { ...PARCEL, account: '900003' },
      ];
      await load({ ...ROLL, taxYear: 2027 }, now, await newestId());
      // #then
      expect(await all('SELECT account, tax_year, market_value FROM parcels ORDER BY account')).toEqual([
        { account: '900001', tax_year: 2027, market_value: 440_000 },
        { account: '900003', tax_year: 2027, market_value: 400_000 },
        { account: 'MU100', tax_year: 2027, market_value: 400_000 },
      ]);
    });

    it('loses none of them when it stops partway', async () => {
      // #given
      const accounts = Array.from({ length: 2_500 }, (_, i) => ({ ...PARCEL, account: String(i + 1) }));
      await load(ROLL, accounts);
      const files = toSqlFiles({ ...ROLL, taxYear: 2027 }, accounts, new Date(), await newestId());
      // #when
      await runFiles(files.slice(0, 2));
      // #then
      expect(await all('SELECT count(*) AS homes, min(tax_year) AS oldest FROM parcels')).toEqual([
        { homes: 2_500, oldest: 2026 },
      ]);
    });
  });

  it('says a county is there only once all of it is', () => {
    // #when
    const files = toSqlFiles(ROLL, [PARCEL], new Date());
    // #then
    expect([files[0], files.at(-1)]).toEqual([
      expect.stringContaining('DELETE FROM rolls'),
      expect.stringContaining('INSERT INTO rolls'),
    ]);
  });
});
