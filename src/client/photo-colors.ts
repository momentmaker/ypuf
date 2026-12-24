/** What a canvas gives back for its pixels: four numbers for each, row by row. */
export interface Picture {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface Spot {
  x: number;
  y: number;
}

const REACH = 4;

const middle = (values: number[]) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/** The color around a spot. The middle one of many, so a gutter or a crack doesn't count. */
export function colorAround({ width, height, data }: Picture, { x, y }: Spot): string {
  const pixels: number[] = [];
  for (let row = Math.max(0, y - REACH); row <= Math.min(height - 1, y + REACH); row++) {
    for (let column = Math.max(0, x - REACH); column <= Math.min(width - 1, x + REACH); column++) {
      pixels.push((row * width + column) * 4);
    }
  }
  const channel = (offset: number) => middle(pixels.map((at) => data[at + offset] ?? 0));
  return `#${[0, 1, 2].map((offset) => channel(offset).toString(16).padStart(2, '0')).join('')}`;
}
