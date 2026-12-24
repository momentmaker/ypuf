import { describe, expect, it } from 'vitest';
import { isSameAddress } from '../src/shared/address.ts';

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
