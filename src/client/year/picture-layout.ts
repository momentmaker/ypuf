/** Tall enough to fill a phone, and what most places to share a picture show whole. */
export const WIDTH = 1080;
export const HEIGHT = 1350;

const EDGE = 40;
const GROUND = 1222;
const HOUSE = 270;
const MAILBOX = 130;
const LARGEST = 1.25;
/** How far up the hill the next row stands, before scaling. */
const ROW_BEHIND = 165;

export interface Spot {
  x: number;
  y: number;
}

export interface PictureLayout {
  scale: number;
  /** The middle of each house, where it stands on the ground. The back row comes first. */
  houses: Spot[];
  mailbox: Spot;
}

function rowsFor(count: number): number {
  if (count <= 4) return 1;
  return count <= 10 ? 2 : 3;
}

/** Finds a place for every house on the picture. The front row also has the mailbox. */
export function placeHouses(count: number): PictureLayout {
  const rows = rowsFor(count);
  const perRow = Math.ceil(count / rows);
  const units = perRow * HOUSE + MAILBOX;
  const scale = Math.min(LARGEST, (WIDTH - 2 * EDGE) / units);
  const front = Math.min(count, perRow);
  const spots = Array.from({ length: rows }, (_, row) => {
    const inRow = Math.min(perRow, count - row * perRow);
    const left = (WIDTH - (inRow * HOUSE + (row === 0 ? MAILBOX : 0)) * scale) / 2;
    return Array.from({ length: Math.max(0, inRow) }, (_, i) => ({
      x: left + (i + 0.5) * HOUSE * scale,
      y: GROUND - row * ROW_BEHIND * scale,
    }));
  });
  const end = (WIDTH + (front * HOUSE + MAILBOX) * scale) / 2;
  return {
    scale,
    houses: spots.toReversed().flat(),
    mailbox: { x: end - (MAILBOX / 2) * scale, y: GROUND },
  };
}
