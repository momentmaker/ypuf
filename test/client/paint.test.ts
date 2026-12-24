import { describe, expect, it } from 'vitest';
import { guessHouse } from '../../src/client/street/paint.ts';

const IDS = Array.from({ length: 40 }, (_, i) => `property-${i}`);
const looksOf = (facts: { yearBuilt: number; squareFeet: number }) =>
  IDS.map((id) => guessHouse('house', id, facts));
const stylesOf = (facts: { yearBuilt: number; squareFeet: number }) =>
  new Set(looksOf(facts).map(({ style }) => style));

describe('a house nobody has described yet', () => {
  it('looks the same every time', () => {
    expect(guessHouse('house', 'a')).toEqual(guessHouse('house', 'a'));
  });

  it.each([
    [{ yearBuilt: 1938, squareFeet: 1100 }, ['bungalow', 'cottage']],
    [{ yearBuilt: 1964, squareFeet: 1500 }, ['ranch']],
    [{ yearBuilt: 1998, squareFeet: 2600 }, ['two_story']],
    [{ yearBuilt: 2021, squareFeet: 2100 }, ['farmhouse', 'modern', 'two_story']],
  ])('built like %o is drawn like others of its time', (facts, styles) => {
    expect([...stylesOf(facts)].toSorted()).toEqual(styles);
  });

  it('is brick or stone when it was built where and when most were', () => {
    const materials = new Set(looksOf({ yearBuilt: 1998, squareFeet: 2600 }).map(({ siding }) => siding));
    expect([...materials].toSorted()).toEqual(['brick', 'stone']);
  });

  it('goes by the kind of building when that says it all', () => {
    expect(guessHouse('fourplex', 'a', { yearBuilt: 1964, squareFeet: 3200 }).style).toBe('fourplex');
  });
});
