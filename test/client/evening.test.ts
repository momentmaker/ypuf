import { describe, expect, it } from 'vitest';
import { eveningAt, eveningSky } from '../../src/client/street/evening.ts';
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
