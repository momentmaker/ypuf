import { describe, expect, it } from 'vitest';
import { addFloor, isTownhouse, readHeader, readProperty } from '../../scripts/counties/travis.ts';

/** A made-up line in the district's real layout: each value goes at its own column, counted from 1. */
function line(values: Record<number, string>): string {
  return Object.entries(values).reduce(
    (text, [start, value]) => text.padEnd(Number(start) - 1).concat(value),
    '',
  );
}

const amount = (dollars: number, width = 15) => String(dollars).padStart(width, '0');

const HOUSE = {
  1: '000000900001',
  13: 'R',
  609: 'SOMEBODY PRIVATE',
  1040: 'W',
  1050: 'MADEUP',
  1100: 'LN',
  1110: 'AUSTIN',
  1140: '78799-1234',
  1686: 'Z100',
  1796: amount(0),
  1811: amount(150_000),
  1826: amount(0),
  1841: amount(250_000),
  1946: amount(380_000),
  2609: 'F',
  2732: 'A1',
  4214: amount(400_000, 14),
  4460: '4242',
};
const floor = (type: string, area: number, more: Record<number, string> = {}) =>
  line({ 1: '000000900001', 41: type, 76: 'WW5', 86: '1998', 94: amount(area), ...more });
const FLOORS = addFloor(undefined, floor('1ST', 1200));

describe("Travis County's list of homes", () => {
  it('says which year and day it is from', () => {
    // #given
    const header = line({ 1: '07/18/2026', 57: '2026', 175: '8.0.0.33' });
    // #when
    const roll = readHeader(header, 'certified');
    // #then
    expect(roll).toEqual({ county: 'travis', taxYear: 2026, stage: 'certified', asOf: '2026-07-18' });
  });

  it('is read whichever 8.0 layout it uses, because those only ever add to the end', () => {
    // #given
    const header = line({ 1: '04/12/2027', 57: '2027', 175: '8.0.0.34' });
    // #then
    expect(readHeader(header, 'preliminary')).toMatchObject({ taxYear: 2027, asOf: '2027-04-12' });
  });

  it('is refused when the district changes to a whole new layout', () => {
    // #given
    const header = line({ 1: '07/18/2027', 57: '2027', 175: '9.0.0.1' });
    // #then
    expect(() => readHeader(header, 'certified')).toThrow('Check the new layout first');
  });

  it('gives the facts of a home, and nothing about its owner', () => {
    // #when
    const parcel = readProperty(line(HOUSE), FLOORS, false);
    // #then
    expect(parcel).toEqual({
      account: '900001',
      address: '4242 W MADEUP LN',
      city: 'AUSTIN',
      zip: '78799',
      building: 'house',
      neighborhood: 'Z100',
      class: 'WW5',
      livingArea: 1200,
      yearBuilt: 1998,
      landValue: 150_000,
      buildingValue: 250_000,
      marketValue: 400_000,
      appraisedValue: 380_000,
      lastYearValue: null,
      isHomestead: false,
    });
  });

  it('adds up the floors, and leaves out garages and porches', () => {
    // #given
    const lines = [floor('1ST', 1200), floor('2ND', 800), floor('041', 400), floor('011', 90)];
    // #when
    const floors = lines.reduce<ReturnType<typeof addFloor>>(addFloor, undefined);
    // #then
    expect(floors?.livingArea).toBe(2000);
  });

  it('takes the age and grade of the biggest floor', () => {
    // #given
    const lines = [floor('1ST', 700, { 76: 'WW4', 86: '1950' }), floor('ADDL', 900)];
    // #when
    const floors = lines.reduce<ReturnType<typeof addFloor>>(addFloor, undefined);
    // #then
    expect(floors).toMatchObject({ class: 'WW5', yearBuilt: 1998 });
  });

  it.each([
    ['A2', 'manufactured'],
    ['A4', 'condo'],
    ['B2', 'duplex'],
    ['B3', 'triplex'],
    ['B4', 'fourplex'],
  ])('reads code %s as %s', (code, building) => {
    // #when
    const parcel = readProperty(line({ ...HOUSE, 2732: code }), FLOORS, false);
    // #then
    expect(parcel?.building).toBe(building);
  });

  it('knows a townhouse by its building type', () => {
    // #given
    const isTownhome = isTownhouse(line({ 1: '000000900001', 29: '16' }));
    // #when
    const parcel = readProperty(line({ ...HOUSE, 2732: 'A4' }), FLOORS, isTownhome);
    // #then
    expect(parcel?.building).toBe('townhouse');
  });

  it.each([
    ['a shop', { 2732: 'F1' }],
    ['a home without a house number', { 4460: '' }],
    ['a home without a value', { 4214: amount(0, 14) }],
    ['furniture and equipment', { 13: 'P' }],
  ])('leaves out %s', (_what, changes) => {
    // #when
    const parcel = readProperty(line({ ...HOUSE, ...changes }), FLOORS, false);
    // #then
    expect(parcel).toBeNull();
  });
});
