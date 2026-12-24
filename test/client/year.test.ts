import { describe, expect, it } from 'vitest';
import { HEIGHT, placeHouses, WIDTH } from '../../src/client/year/picture-layout.ts';

const HOUSE = 270;

describe('houses on the picture of the year', () => {
  it.each([1, 2, 3, 4, 5, 8, 10, 11, 20])('all fit when there are %i', (count) => {
    const { houses, mailbox, scale } = placeHouses(count);
    const half = (HOUSE / 2) * scale;
    expect(houses).toHaveLength(count);
    expect(Math.min(...houses.map(({ x }) => x - half))).toBeGreaterThanOrEqual(39);
    expect(Math.max(...houses.map(({ x }) => x + half), mailbox.x)).toBeLessThanOrEqual(WIDTH - 39);
    expect(Math.max(...houses.map(({ y }) => y))).toBeLessThan(HEIGHT);
  });

  it('stay clear of the words above them', () => {
    const tops = [1, 4, 10, 20].map((count) => {
      const { houses, scale } = placeHouses(count);
      return Math.min(...houses.map(({ y }) => y - 200 * scale));
    });
    expect(Math.min(...tops)).toBeGreaterThan(840);
  });

  it('are drawn from the back to the front', () => {
    const depths = placeHouses(12).houses.map(({ y }) => y);
    expect(depths).toEqual(depths.toSorted((a, b) => a - b));
  });

  it('leave an empty street with only the mailbox', () => {
    expect(placeHouses(0)).toMatchObject({ houses: [], mailbox: { x: WIDTH / 2 } });
  });
});
