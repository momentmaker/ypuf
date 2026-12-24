import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { type MadeUpHome, madeUpSql } from '../../scripts/counties/made-up.ts';
import { buildCase } from '../../src/server/taxes/case.ts';
import { findCandidates, findNeighbors, loadRolls } from '../../src/server/taxes/parcels.ts';
import type { TaxCase } from '../../src/shared/taxes.ts';
import { CREEK_HOUSE, HOME, seedCounty } from '../taxes/homes.ts';

const OAK: MadeUpHome = {
  county: 'travis',
  address: '1200 Imaginary Oak Ln',
  city: 'Austin',
  zip: '78799',
  building: 'house',
  livingArea: 1840,
  yearBuilt: 1996,
  landValue: 150_000,
  marketValue: 462_000,
  similarHomes: 415_000,
};
const LOADED_AT = new Date('2026-12-24T00:00:00Z');

const counties = (): D1Database => {
  if (!env.COUNTIES) throw new Error('The tests need the county database');
  return env.COUNTIES;
};

async function load(homes: MadeUpHome[], taxYear = 2027): Promise<void> {
  const statements = madeUpSql(taxYear, homes, LOADED_AT).split(/;\n?/).filter(Boolean);
  for (const statement of statements) await counties().prepare(statement).run();
}

async function caseFor({ address, zip }: MadeUpHome): Promise<TaxCase> {
  const [[home] = []] = await findCandidates(counties(), [{ street: address, zip }]);
  if (!home) throw new Error(`${address} should be there`);
  const [neighbors = []] = await findNeighbors(counties(), [home]);
  return buildCase(home, neighbors, 2);
}

const accounts = async () =>
  (await counties().prepare('SELECT account FROM parcels ORDER BY account').all()).results.map(
    ({ account }) => account,
  );

describe('loading made-up homes', () => {
  beforeEach(async () => {
    await counties().batch([
      counties().prepare('DELETE FROM parcels'),
      counties().prepare('DELETE FROM rolls'),
    ]);
  });

  it('puts the middle of the similar homes where it was asked to be', async () => {
    // #when
    await load([OAK]);
    // #then
    expect(Math.abs(((await caseFor(OAK)).opinion ?? 0) - OAK.similarHomes)).toBeLessThan(50);
  });

  it('makes a case worth protesting when the similar homes are lower', async () => {
    // #when
    await load([OAK]);
    // #then
    expect((await caseFor(OAK)).verdict).toBe('protest');
  });

  it('makes no case when they are higher', async () => {
    // #given
    const fair = { ...OAK, similarHomes: 480_000 };
    // #when
    await load([fair]);
    // #then
    expect((await caseFor(fair)).verdict).toBe('fair');
  });

  it('keeps two homes on one street apart', async () => {
    // #given
    const nextDoor = { ...OAK, address: '1204 Imaginary Oak Ln', similarHomes: 480_000 };
    // #when
    await load([OAK, nextDoor]);
    // #then
    const found = await findCandidates(counties(), [{ street: nextDoor.address, zip: nextDoor.zip }]);
    expect(found[0]).toHaveLength(1);
  });

  it('says which year the values are for when the county has none yet', async () => {
    // #when
    await load([OAK], 2027);
    // #then
    expect(await loadRolls(counties())).toMatchObject([{ county: 'travis', taxYear: 2027 }]);
  });

  it('takes the new year when it is loaded again', async () => {
    // #given
    await load([OAK], 2027);
    // #when
    await load([OAK], 2026);
    // #then
    expect((await caseFor(OAK)).home.taxYear).toBe(2026);
  });

  it('follows the real values when the county has them', async () => {
    // #given
    await seedCounty({ homes: [HOME], roll: { county: 'travis', taxYear: 2026 } });
    // #when
    await load([OAK], 2027);
    // #then
    expect((await caseFor(OAK)).home.taxYear).toBe(2026);
  });

  it('leaves the real homes alone, and replaces its own', async () => {
    // #given
    await seedCounty({ homes: [CREEK_HOUSE] });
    await load([OAK, { ...OAK, address: '7 Imaginary Elm Ct' }]);
    const before = await accounts();
    // #when
    await load([OAK]);
    // #then
    const after = await accounts();
    expect([before.length, after.length, after.includes(CREEK_HOUSE.account)]).toEqual([33, 17, true]);
  });
});
