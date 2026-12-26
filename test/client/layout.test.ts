import { describe, expect, it } from 'vitest';
import { layOut } from '../../src/client/street/layout.ts';

const HOUSE_HEIGHT = 264;

const TABS = 64;
const street = (width: number, height: number) => ({ width, height });

/** The street on a screen of this size, after the page has grown as tall as it asks for. */
function onScreen(width: number, height: number, wordsBottom: number, isAsking: boolean, houses = 3) {
  const isPhone = width <= 760;
  const contents = { houses, isAsking, isShort: height < (isPhone ? 764 : 720) };
  const tabs = isPhone ? TABS : 0;
  const { neededHeight } = layOut(street(width, height - tabs), wordsBottom, contents);
  const page = Math.max(height, neededHeight);
  const { below, scale } = layOut(street(width, page - tabs), wordsBottom, contents);
  return { page, roof: page - tabs - below - HOUSE_HEIGHT * scale };
}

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
      const { scale, below } = layOut(street(width, height), wordsBottom, {
        houses,
        isAsking,
        isShort: height < 700,
      });
      expect(height - below - HOUSE_HEIGHT * scale).toBeGreaterThanOrEqual(wordsBottom);
    }
  });

  it('keeps the words under a house wide enough when the house is small', () => {
    const { scale, lot } = layOut(street(1366, 700), 250, { houses: 3, isAsking: false, isShort: true });
    expect(scale).toBeLessThan(0.8);
    expect(lot).toBeGreaterThanOrEqual(240);
  });

  it.each([1, 2, 3])('fits %i houses on a laptop without scrolling', (houses) => {
    const layout = layOut(street(1440, 900), 335, { houses, isAsking: false, isShort: false });
    expect(widthOf(houses, layout)).toBeLessThanOrEqual(1440 - 90 + 1);
  });

  it('draws larger houses on a tablet held upright than on a crowded laptop', () => {
    const many = { houses: 6, isAsking: false, isShort: false };
    const tablet = layOut(street(820, 1180), 330, many);
    expect(tablet.scale).toBeGreaterThan(layOut(street(1440, 900), 335, many).scale);
  });

  it('gives one house most of a phone, and lets the next one peek in', () => {
    const { lot } = layOut(street(390, 780), 260, { houses: 3, isAsking: false, isShort: false });
    expect(lot).toBeGreaterThan(290);
    expect(lot).toBeLessThan(340);
  });

  it('leaves more room below the houses for a question', () => {
    const [asking, quiet] = [true, false].map((isAsking) =>
      layOut(street(1440, 900), 245, { houses: 3, isAsking, isShort: false }),
    );
    expect(asking?.below).toBeGreaterThan((quiet?.below ?? 0) + 60);
  });

  it('never draws a house too small to recognize', () => {
    const { scale } = layOut(street(360, 600), 420, { houses: 3, isAsking: false, isShort: true });
    expect(scale).toBe(0.55);
  });
});

describe('a street under many words', () => {
  it.each([360, 390, 412, 768, 1024, 1366, 1920])(
    'has no roof over them, however tall a screen %i wide is',
    (width) => {
      // #given
      const heights = Array.from({ length: 60 }, (_, i) => 560 + i * 10);
      const screens = heights.flatMap((height) =>
        [152, 175, 230, 330].flatMap((words) =>
          [true, false].map((isAsking) => ({ height, words, isAsking })),
        ),
      );
      // #when
      const covered = screens.filter(
        ({ height, words, isAsking }) => onScreen(width, height, words, isAsking).roof < words,
      );
      // #then
      expect(covered).toEqual([]);
    },
  );

  it.each([
    ['a laptop', 1440, 900, 330, false],
    ['a small laptop with a question', 1366, 650, 179, true],
  ])('needs no more than the screen when the words are short on %s', (_, width, height, words, isAsking) => {
    expect(onScreen(width, height, words, isAsking).page).toBe(height);
  });

  it('leaves the answer to a question above the fold of a phone in a browser', () => {
    expect(onScreen(390, 664, 170, true).page).toBeLessThan(715);
  });
});
