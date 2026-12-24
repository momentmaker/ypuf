import { describe, expect, it } from 'vitest';
import { readWilliamson, type SourceRow } from '../../scripts/counties/williamson.ts';

/** Made-up rows with the same columns as the district's tables. */
const HOUSE: SourceRow = {
  propertyid: '77',
  quickrefid: 'R900077',
  tax_year: '2026',
  streetnumber: '4242',
  streetdirectional: 'E',
  streetname: 'MADEUP',
  streetsuffix: 'BND',
  city: 'ROUND ROCK',
  zip: '78699-0001',
  neighborhoodcode: 'Z12345',
  totalsqftlivingarea: '1650.0',
  totallandmktvalue: '90000',
  totalimpmktvalue: '260000',
  totalpropmktvalue: '350000',
  totalassessedvalue: '340000',
  datadate: '2026-11-25T00:00:00.000',
};
const BUILDING: SourceRow = { quickrefid: 'R900077', segclass: 'R4', actyrbuilt: '2004', fsptb: 'A1' };

const read = ({ properties = [HOUSE], buildings = [BUILDING], homesteads = [], lastYear = [] } = {}) =>
  readWilliamson({ properties, buildings, homesteads, lastYear }, 'certified');

describe("Williamson County's list of homes", () => {
  it('says which year and day it is from', () => {
    // #when
    const { roll } = read();
    // #then
    expect(roll).toEqual({ county: 'williamson', taxYear: 2026, stage: 'certified', asOf: '2026-11-25' });
  });

  it('gives the facts of a home', () => {
    // #when
    const { parcels } = read();
    // #then
    expect(parcels).toEqual([
      {
        account: 'R900077',
        address: '4242 E MADEUP BND',
        city: 'ROUND ROCK',
        zip: '78699',
        building: 'house',
        neighborhood: 'Z12345',
        class: 'R4',
        livingArea: 1650,
        yearBuilt: 2004,
        landValue: 90_000,
        buildingValue: 260_000,
        marketValue: 350_000,
        appraisedValue: 340_000,
        lastYearValue: null,
        isHomestead: false,
      },
    ]);
  });

  it('adds what the district ended up with last year', () => {
    // #given
    const lastYear: SourceRow[] = [{ propertyid: '77', adhoctaxyear: '2025', finaltotal: '325000' }];
    // #when
    const { parcels } = readWilliamson(
      { properties: [HOUSE], buildings: [BUILDING], homesteads: [], lastYear },
      'certified',
    );
    // #then
    expect(parcels[0]?.lastYearValue).toBe(325_000);
  });

  it('knows which homes have a homestead exemption', () => {
    // #when
    const { parcels } = readWilliamson(
      { properties: [HOUSE], buildings: [BUILDING], homesteads: [{ propertyid: '77' }], lastYear: [] },
      'certified',
    );
    // #then
    expect(parcels[0]?.isHomestead).toBe(true);
  });

  it('keeps one of each home, because the district lists some twice', () => {
    // #when
    const { parcels } = read({ properties: [HOUSE, { ...HOUSE }] });
    // #then
    expect(parcels).toHaveLength(1);
  });

  it('takes the first building when a home has several', () => {
    // #given
    const guestHouse = { ...BUILDING, segclass: 'R1', actyrbuilt: '1970' };
    // #when
    const { parcels } = read({ buildings: [BUILDING, guestHouse] });
    // #then
    expect(parcels[0]).toMatchObject({ class: 'R4', yearBuilt: 2004 });
  });

  it.each([
    ['A2', 'manufactured'],
    ['A8', 'condo'],
    ['A9', 'townhouse'],
    ['B2', 'duplex'],
    ['B4', 'three_or_more'],
  ])('reads code %s as %s', (fsptb, building) => {
    // #when
    const { parcels } = read({ buildings: [{ ...BUILDING, fsptb }] });
    // #then
    expect(parcels[0]?.building).toBe(building);
  });

  it('leaves out anything that is not a home', () => {
    // #when
    const { parcels } = read({ buildings: [{ ...BUILDING, fsptb: 'F1' }] });
    // #then
    expect(parcels).toEqual([]);
  });

  it('refuses a table that mixes two years', () => {
    // #given
    const properties = [HOUSE, { ...HOUSE, quickrefid: 'R900078', tax_year: '2027' }];
    // #then
    expect(() => read({ properties })).toThrow('Expected one tax year');
  });
});
