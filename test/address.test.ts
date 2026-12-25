import { describe, expect, it } from 'vitest';
import { homeAt, isSameAddress } from '../src/shared/address.ts';

const at = (street: string, zip = '78664') => ({ street, zip });

describe('isSameAddress', () => {
  it.each([
    ['1204 Maple Street', '1204 maple st.'],
    ['88 N. Cedar Lane', '88 North Cedar Ln'],
    ['410 Oak Bend Dr, Unit B', '410 Oak Bend Drive #B'],
    ['31  Limestone Court', '31 Limestone Ct'],
    ['7 Saint Elmo Rd Apt 4', '7 Saint Elmo Road Unit 4'],
  ])('%s is %s', (one, other) => {
    expect(isSameAddress(at(one), at(other))).toBe(true);
  });

  it.each([
    ['1204 Maple Street', '1206 Maple Street'],
    ['1204 Maple Street', '1204 Maple Drive'],
    ['410 Oak Bend Dr Unit A', '410 Oak Bend Dr Unit B'],
    ['410 Oak Bend Dr', '410 Oak Bend Dr Unit B'],
  ])('%s is not %s', (one, other) => {
    expect(isSameAddress(at(one), at(other))).toBe(false);
  });

  it('ignores the last four digits of the ZIP code', () => {
    expect(isSameAddress(at('1 Elm St', '78664-1234'), at('1 Elm St'))).toBe(true);
  });

  it('needs the same ZIP code', () => {
    expect(isSameAddress(at('1 Elm St', '78665'), at('1 Elm St'))).toBe(false);
  });
});

describe('finding the home that a receipt is for', () => {
  const maple = at('1204 Maple Street', '78704');
  const oakA = at('410 Oak Bend Dr Unit A');
  const oakB = at('410 Oak Bend Dr Unit B');
  const fourplex = at('88 N. Cedar Lane');
  const homes = [maple, oakA, oakB, fourplex];

  it.each([
    ['the same address', { street: '1204 maple st', zip: '78704' }, maple],
    ['no ZIP code', { street: '1204 Maple St.', zip: null }, maple],
    ['one of two units', { street: '410 Oak Bend Drive #B', zip: '78664' }, oakB],
    ['a unit in a building that is one record', { street: '88 North Cedar Ln Apt 3', zip: null }, fourplex],
  ])('takes %s', (_, written, home) => {
    expect(homeAt(written, homes)).toBe(home);
  });

  it.each([
    ['another ZIP code', { street: '1204 Maple Street', zip: '78664' }],
    ['a building with two of the owner’s units and no unit', { street: '410 Oak Bend Dr', zip: '78664' }],
    ['a unit that isn’t the owner’s', { street: '410 Oak Bend Dr Unit C', zip: '78664' }],
    ['the owner’s own house', { street: '9 Elsewhere Ln', zip: null }],
  ])('doesn’t guess with %s', (_, written) => {
    expect(homeAt(written, homes)).toBeUndefined();
  });
});
