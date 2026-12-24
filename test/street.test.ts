import { describe, expect, it } from 'vitest';
import { readable, readStreet, streetKey } from '../src/shared/street.ts';

const keyOf = (text: string) => streetKey(readStreet(text));

describe('readStreet', () => {
  it('takes an address apart', () => {
    expect(readStreet('1107 W. Sample Creek Drive, Unit B')).toEqual({
      number: '1107',
      direction: 'w',
      name: 'samplecreek',
      suffix: 'dr',
      unit: 'b',
    });
  });

  it.each([
    ['410 Oak Bend Trail', '410 OAK BEND TRL'],
    ['410 Oak Bend Tr.', '410 OAK BEND TRAIL'],
    ['88 East 8th Street', '88 E 8 ST'],
    ['88 E Eighth St', '88 E 8 ST'],
    ['12 Mc Sample Rd', '12 MCSAMPLE RD'],
    ["7 O'Sample Lane", '7 OSAMPLE LN'],
    ['31 Limestone Ct Apt 4', '31 LIMESTONE CT # 4'],
    ['9 Sample Loop N', '9 N SAMPLE LP'],
  ])('reads %s and %s the same way', (typed, district) => {
    expect(readStreet(typed)).toEqual(readStreet(district));
  });

  it('knows a street can be named after a direction or a suffix', () => {
    expect(readStreet('301 West Ave')).toMatchObject({ direction: '', name: 'w', suffix: 'ave' });
    expect(readStreet('20 Park Pl')).toMatchObject({ name: 'park', suffix: 'pl' });
    expect(readStreet('20 Broadway')).toMatchObject({ name: 'broadway', suffix: '' });
  });
});

describe('streetKey', () => {
  it('is the same for homes that differ only in direction, suffix, or unit', () => {
    expect(keyOf('1107 W Sample St # B')).toBe(keyOf('1107 Sample Court'));
  });

  it('tells house numbers and street names apart', () => {
    expect(new Set(['1107 Sample St', '1109 Sample St', '1107 Simple St'].map(keyOf)).size).toBe(3);
  });
});

describe('writing an address the way a person would', () => {
  it.each([
    ['1204 IMAGINARY OAK LN', '1204 Imaginary Oak Ln'],
    ['4200 W 5TH ST', '4200 W 5th St'],
    ['12 N FM 620', '12 N FM 620'],
    ['9 MCNEIL DR # 9-D', '9 McNeil Dr # 9-D'],
    ["31 O'MADEUP CV", "31 O'Madeup Cv"],
    ['77 Pretend Creek Dr', '77 Pretend Creek Dr'],
    ['ROUND ROCK', 'Round Rock'],
  ])('%s', (capitals, words) => {
    expect(readable(capitals)).toBe(words);
  });
});
