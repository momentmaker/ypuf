import { describe, expect, it } from 'vitest';
import { findHome, likeness } from '../../src/server/taxes/match.ts';
import type { CountyHome } from '../../src/shared/taxes.ts';
import { HOME } from './homes.ts';

const at = (address: string, changes: Partial<CountyHome> = {}): CountyHome => ({
  ...HOME,
  address,
  account: address,
  ...changes,
});
const find = (street: string, candidates: CountyHome[], zip = '78799') =>
  findHome({ street, zip }, candidates);

describe('finding a property in the county records', () => {
  it.each([
    ['4242 Madeup Lane', '4242 MADEUP LN'],
    ['4242 W. Madeup Ln', '4242 W MADEUP LN'],
    ['4242 madeup', '4242 MADEUP LN'],
    ['4242 Mc Madeup Dr', '4242 MCMADEUP DR'],
    ['4242 East 8th Street', '4242 E 8 ST'],
    ['4242 Madeup Ln, Unit B', '4242 MADEUP LN # B'],
  ])('knows that %s is %s', (street, address) => {
    // #given
    const home = at(address);
    // #then
    expect(find(street, [home])).toEqual({ kind: 'matched', home });
  });

  it('is not fooled by the same street in the other half of town', () => {
    // #given
    const [east, west] = [at('4242 E MADEUP LN'), at('4242 W MADEUP LN')];
    // #then
    expect(find('4242 West Madeup Ln', [east, west])).toEqual({ kind: 'matched', home: west });
  });

  it('asks when two homes fit', () => {
    // #given
    const halves = [at('4242 MADEUP LN # A'), at('4242 MADEUP LN # B')];
    // #then
    expect(find('4242 Madeup Ln', halves)).toEqual({ kind: 'choose', choices: halves });
  });

  it('asks when only the ZIP code is different', () => {
    // #given
    const home = at('4242 MADEUP LN', { zip: '78798' });
    // #then
    expect(find('4242 Madeup Ln', [home])).toEqual({ kind: 'choose', choices: [home] });
  });

  it('asks when the county has another unit there', () => {
    // #given
    const home = at('4242 MADEUP LN # A');
    // #then
    expect(find('4242 Madeup Ln Unit C', [home])).toEqual({ kind: 'choose', choices: [home] });
  });

  it('suggests a street that is spelled almost the same, best first', () => {
    // #given
    const [close, closest] = [at('4242 MADDUPE LN'), at('4242 MADEUPP LN')];
    // #when
    const match = find('4242 Madeup Ln', [at('4242 OTHERWISE DR'), close, closest]);
    // #then
    expect(match).toEqual({ kind: 'choose', choices: [closest, close] });
  });

  it('says so when there is nothing like it', () => {
    expect(find('4242 Madeup Ln', [at('4242 OTHERWISE DR')])).toEqual({ kind: 'not_found' });
  });
});

describe('how alike two names are', () => {
  it.each([
    ['the same', 'madeup', 'madeup', 1],
    ['nothing alike', 'madeup', 'zzz', 0],
    ['too short to compare', 'a', 'b', 0],
  ])('%s', (_what, a, b, score) => {
    expect(likeness(a, b)).toBe(score);
  });
});
