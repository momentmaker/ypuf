const PHONE_WIDTH = 760;
const HOUSE_WIDTH = 270;
/** From the tallest chimney down to where the grass ends. */
const HOUSE_HEIGHT = 264;
const SMALL_WIDTH = 130;
const SMALL_PADDING = 24;
const EDGES = 90;
/** Narrower than this, the words under a house break up. */
const NARROWEST_LOT = 256;
const NARROWEST_SMALL_LOT = 148;
const ROOM_UNDER_HEADLINE = 8;
const SMALLEST_HOUSE = 0.55;
/** The bar at the bottom of a phone. */
const TABS_HEIGHT = 64;

/** The same screens as in the stylesheets. A browser's own bars make most phones this short. */
export const SHORT_SCREEN =
  '(max-width: 760px) and (max-height: 763px), (min-width: 761px) and (max-height: 719px)';

export interface StreetLayout {
  /** How large the houses are drawn. */
  scale: number;
  /** How wide a house's place on the street is. It can be wider than the house. */
  lot: number;
  /** For the mailbox. */
  smallLot: number;
  gap: number;
  /** The height under a house for its words. It stays the same while lights go out, so the street stays put. */
  below: number;
  /** The least height of the whole scene that keeps roofs off the words. */
  neededHeight: number;
}

interface Contents {
  houses: number;
  /** There is a question below the houses, or what can wait. */
  isAsking: boolean;
  /** The screen matches `SHORT_SCREEN`. The street can't tell, because the page grows with its words. */
  isShort: boolean;
}

interface Below {
  /** Enough for the words under a house. */
  quiet: number;
  asking: number;
}

const BELOW: Record<'shortPhone' | 'phone' | 'short' | 'roomy', Below> = {
  shortPhone: { quiet: 264, asking: 316 },
  phone: { quiet: 264, asking: 424 },
  short: { quiet: 244, asking: 312 },
  roomy: { quiet: 268, asking: 360 },
};

/** How many lots the sleeping houses on the hill take. */
export const HILL_LOTS = 1.6;

/** How many houses fit up front, next to a hill of sleeping ones. */
export function roomUpFront(width: number): number {
  return Math.min(
    5,
    Math.max(1, Math.floor((width - EDGES - NARROWEST_SMALL_LOT) / NARROWEST_LOT - HILL_LOTS)),
  );
}

/** Houses are as large as the street allows without a roof running into the words above it. */
export function layOut(
  { width, height }: { width: number; height: number },
  wordsBottom: number,
  { houses, isAsking, isShort }: Contents,
): StreetLayout {
  const isPhone = width <= PHONE_WIDTH;
  const screen = isPhone ? (isShort ? 'shortPhone' : 'phone') : isShort ? 'short' : 'roomy';
  const below = BELOW[screen][isAsking ? 'asking' : 'quiet'];
  const tallest = (height - wordsBottom - ROOM_UNDER_HEADLINE - below) / HOUSE_HEIGHT;
  const neededHeight =
    wordsBottom + ROOM_UNDER_HEADLINE + SMALLEST_HOUSE * HOUSE_HEIGHT + below + (isPhone ? TABS_HEIGHT : 0);
  const sized = (wanted: number) => Math.max(SMALLEST_HOUSE, Math.min(wanted, tallest));

  if (isPhone) {
    const lot = width * 0.78;
    const scale = sized(lot / HOUSE_WIDTH);
    return { scale, lot, smallLot: smallLotFor(scale), gap: 0, below, neededHeight };
  }

  const gap = houses <= 3 ? 36 : 0;
  const room = width - EDGES - SMALL_PADDING - gap * houses;
  const fits = room / (houses * HOUSE_WIDTH + SMALL_WIDTH);
  const isScrolled = fits < 0.86;
  if (isScrolled) {
    const isTall = height > width;
    const scale = sized(isTall ? (width * 0.42) / HOUSE_WIDTH : 0.96);
    return { scale, lot: lotFor(scale), smallLot: smallLotFor(scale), gap, below, neededHeight };
  }
  const largest = houses <= 1 ? 1.5 : houses <= 3 ? 1.2 : 1.12;
  const scale = sized(Math.min(fits, largest));
  return {
    scale,
    lot: Math.min(lotFor(scale), Math.max(fits, scale) * HOUSE_WIDTH),
    smallLot: Math.min(smallLotFor(scale), Math.max(fits, scale) * SMALL_WIDTH + SMALL_PADDING),
    gap,
    below,
    neededHeight,
  };
}

const lotFor = (scale: number) => Math.max(NARROWEST_LOT, scale * HOUSE_WIDTH);
const smallLotFor = (scale: number) => Math.max(NARROWEST_SMALL_LOT, scale * SMALL_WIDTH + SMALL_PADDING);

export interface Hill {
  /** From the back to the front. */
  rows: { y: number; spots: number[] }[];
  scale: number;
}

const ROW_HEIGHT = 58;
const LARGEST_ON_HILL = 0.4;

/** Where small houses stand on a hill of this width. Each row fills the gaps of the one behind it. */
export function hillSpots(count: number, width: number): Hill {
  const rowCount = count > 12 ? 3 : count > 4 ? 2 : 1;
  const perRow = Math.ceil(count / rowCount);
  const step = width / (perRow + 0.5);
  const rows = Array.from({ length: rowCount }, (_, row) => {
    const isLast = row === rowCount - 1;
    const here = isLast ? count - perRow * row : perRow;
    return {
      y: (row - rowCount + 1) * ROW_HEIGHT,
      spots: Array.from({ length: here }, (_, i) => step * (i + 0.5 + (row % 2) * 0.5)),
    };
  });
  return { rows, scale: Math.min(LARGEST_ON_HILL, (step * 1.12) / HOUSE_WIDTH) };
}
