import { describe, expect, it } from 'vitest';
import { eveningAt, eveningSky, nightfallAt } from '../../src/client/street/evening.ts';
import { inkOn } from '../../src/client/street/sky.ts';

describe('the evening on the front page', () => {
  it('starts at sunset', () => {
    expect(eveningAt(0, 0)).toBe(-2);
  });

  it('gets darker while someone watches, without scrolling', () => {
    expect(eveningAt(1, 0)).toBeLessThan(eveningAt(0.5, 0));
  });

  it('ends at midnight at the bottom of the page', () => {
    expect(eveningAt(1, 1)).toBe(-18);
  });

  it('never gets lighter while someone scrolls down', () => {
    const heights = Array.from({ length: 21 }, (_, i) => eveningAt(0.4, i / 20));
    expect(heights).toEqual(heights.toSorted((a, b) => b - a));
  });

  it('keeps the same ink from start to end', () => {
    const inks = Array.from({ length: 33 }, (_, i) => inkOn(eveningSky(-2 - i / 2).light));
    expect(new Set(inks)).toEqual(new Set(['#ffffff']));
  });
});

describe('the night after the last question', () => {
  it('starts low even at noon, so nobody has to wait for it', () => {
    expect([nightfallAt(60, 0), nightfallAt(60, 1)]).toEqual([4, -13]);
  });

  it('goes on from where an evening sun already is', () => {
    expect(nightfallAt(-3, 0)).toBe(-3);
  });

  it('changes nothing at night', () => {
    expect(nightfallAt(-30, 0.5)).toBeNull();
  });
});
