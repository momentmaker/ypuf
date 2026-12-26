import { describe, expect, it } from 'vitest';
import { layOut } from '../../src/client/street/layout.ts';

const HOUSE_HEIGHT = 264;

const street = (width: number, height: number) => ({ width, height });

const widthOf = (houses: number, { lot, smallLot, gap }: ReturnType<typeof layOut>) =>
  houses * lot + smallLot + gap * houses;

describe('layOut', () => {
  it.each([
    [1440, 900, 335, false],
    [1920, 950, 335, false],
    [1440, 780, 280, false],
    [1366, 650, 245, false],
    [820, 1180, 330, false],
    [1440, 900, 245, true],
    [1366, 650, 185, true],
    [390, 780, 190, true],
  ])('keeps roofs out of the words at %i by %i, %i, %s', (width, height, wordsBottom, isAsking) => {
    for (const houses of [1, 2, 3, 5, 12]) {
      const { scale, below } = layOut(street(width, height), wordsBottom, { houses, isAsking });
      expect(height - below - HOUSE_HEIGHT * scale).toBeGreaterThanOrEqual(wordsBottom);
    }
  });

  it('keeps the words under a house wide enough when the house is small', () => {
    const { scale, lot } = layOut(street(1366, 700), 250, { houses: 3, isAsking: false });
    expect(scale).toBeLessThan(0.8);
    expect(lot).toBeGreaterThanOrEqual(240);
  });

  it.each([1, 2, 3])('fits %i houses on a laptop without scrolling', (houses) => {
    const layout = layOut(street(1440, 900), 335, { houses, isAsking: false });
    expect(widthOf(houses, layout)).toBeLessThanOrEqual(1440 - 90 + 1);
  });

  it('draws larger houses on a tablet held upright than on a crowded laptop', () => {
    const many = { houses: 6, isAsking: false };
    const tablet = layOut(street(820, 1180), 330, many);
    expect(tablet.scale).toBeGreaterThan(layOut(street(1440, 900), 335, many).scale);
  });

  it('gives one house most of a phone, and lets the next one peek in', () => {
    const { lot } = layOut(street(390, 780), 260, { houses: 3, isAsking: false });
    expect(lot).toBeGreaterThan(290);
    expect(lot).toBeLessThan(340);
  });

  it('leaves more room below the houses for a question', () => {
    const [asking, quiet] = [true, false].map((isAsking) =>
      layOut(street(1440, 900), 245, { houses: 3, isAsking }),
    );
    expect(asking?.below).toBeGreaterThan((quiet?.below ?? 0) + 60);
  });

  it('never draws a house too small to recognize', () => {
    const { scale } = layOut(street(360, 600), 420, { houses: 3, isAsking: false });
    expect(scale).toBe(0.55);
  });
});

describe('a street under many words', () => {
  const contents = { houses: 3, isAsking: false };

  it.each([
    ['a short phone', { width: 393, height: 600 }, 64],
    ['a small laptop', { width: 1280, height: 640 }, 0],
  ])('asks for enough height that no roof covers them on %s', (_, size, tabs) => {
    const wordsBottom = 330;
    const { neededHeight } = layOut(size, wordsBottom, contents);
    const grown = layOut({ ...size, height: neededHeight - tabs }, wordsBottom, contents);
    expect(neededHeight - tabs - grown.below - 264 * grown.scale).toBeGreaterThanOrEqual(wordsBottom);
  });

  it.each([
    ['a laptop', { width: 1440, height: 900 }, 330, false],
    ['a small laptop with a question', { width: 1366, height: 650 }, 185, true],
  ])('needs no more than the screen when the words are short on %s', (_, size, wordsBottom, isAsking) => {
    expect(layOut(size, wordsBottom, { houses: 3, isAsking }).neededHeight).toBeLessThanOrEqual(size.height);
  });

  it('leaves the answer to a question above the fold of a phone in a browser', () => {
    const { neededHeight } = layOut({ width: 390, height: 600 }, 170, { houses: 3, isAsking: true });
    expect(neededHeight).toBeLessThan(690);
  });
});
