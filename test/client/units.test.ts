import { describe, expect, it } from 'vitest';
import { emptyUnit, nextUnitName, unitFields, unitsFor } from '../../src/client/units.ts';
import { placeType, unitWords } from '../../src/shared/buildings.ts';

const names = (units: { name: string }[]) => units.map(({ name }) => name);

describe('units while typing', () => {
  it.each([
    ['house', []],
    ['condo', []],
    ['duplex', ['A', 'B']],
    ['triplex', ['A', 'B', 'C']],
    ['fourplex', ['A', 'B', 'C', 'D']],
    ['apartments', ['1', '2', '3', '4', '5', '6']],
  ] as const)('start with what a %s usually has', (building, expected) => {
    expect(names(unitsFor(building, []))).toEqual(expected);
  });

  it('keep what was typed when the building changes', () => {
    const typed = [{ ...emptyUnit('Front'), bedrooms: '2' }, emptyUnit('Back')];
    expect(names(unitsFor('triplex', typed))).toEqual(['Front', 'Back', 'C']);
  });

  it.each([
    [['A', 'B'], 'C'],
    [['A', 'C'], 'B'],
    [['101', '1'], '2'],
    [['Front', 'Back'], '1'],
  ])('suggest a name after %j', (taken, next) => {
    expect(nextUnitName(taken.map((name) => ({ name })))).toBe(next);
  });

  it('send empty boxes as unknown', () => {
    expect(unitFields({ ...emptyUnit(' A '), bathrooms: '1.5' })).toEqual({
      name: 'A',
      bedrooms: null,
      bathrooms: 1.5,
      squareFeet: null,
    });
  });
});

describe('what a place is called', () => {
  it.each([
    ['B', 'Unit B'],
    ['102', 'Unit 102'],
    ['Garage apartment', 'Garage apartment'],
  ])('names %s', (name, words) => {
    expect(unitWords(name)).toBe(words);
  });

  it('goes by the building, and by the kind when nobody said', () => {
    expect(placeType({ building: 'condo', kind: 'short_term' })).toBe('Condo');
    expect(placeType({ building: null, kind: 'land' })).toBe('Land');
  });
});
