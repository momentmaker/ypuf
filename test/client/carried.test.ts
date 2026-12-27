import { describe, expect, it } from 'vitest';
import { carry, takeCarried } from '../../src/client/carried.ts';

const file = new File(['x'], 'december.csv');

describe('files on their way to another page', () => {
  it('only go to the group of rentals that they are for', () => {
    // #given
    carry('statement', [file], 'lake');
    // #when
    const elsewhere = takeCarried('statement', 'town');
    // #then
    expect([elsewhere, takeCarried('statement', 'lake')]).toEqual([null, [file]]);
  });

  it('arrive once', () => {
    // #given
    carry('lease', [file]);
    // #when
    takeCarried('lease');
    // #then
    expect(takeCarried('lease')).toBeNull();
  });
});
