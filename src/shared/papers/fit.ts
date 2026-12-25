/** A font that knows how wide words are. The website and the PDF use the same one, so words break in the same places. */
export interface Measured {
  widthOfTextAtSize: (words: string, size: number) => number;
}

/** Breaks where the paper is full, and in the middle of a word only when that alone is too wide. */
export function wrap(
  text: string,
  { font, size }: { font: Measured; size: number },
  width: number,
): string[] {
  const fits = (words: string) => font.widthOfTextAtSize(words, size) <= width;
  return text.split('\n').flatMap((paragraph) => {
    const lines: string[] = [];
    let line = '';
    for (const word of paragraph.split(' ')) {
      const longer = line === '' ? word : `${line} ${word}`;
      if (fits(longer)) {
        line = longer;
        continue;
      }
      if (line !== '') lines.push(line);
      line = word;
      while (!fits(line)) {
        // One letter that is too wide stays, or this would never end.
        if (line.length === 1) break;
        let end = line.length - 1;
        while (end > 1 && !fits(line.slice(0, end))) end -= 1;
        lines.push(line.slice(0, end));
        line = line.slice(end);
      }
    }
    return [...lines, line];
  });
}

/** A signature may be a little taller than its line. */
const OVER_THE_LINE = 1.5;
const MOST_SCALE = 0.25;

/** Someone's drawing as large as it fits, standing on the bottom of the box, as points from its top left corner. */
export function placeStrokes(
  strokes: readonly (readonly number[])[],
  { width, height }: { width: number; height: number },
): [number, number][][] {
  const points = strokes.map((stroke) =>
    Array.from({ length: Math.floor(stroke.length / 2) }, (_, i): [number, number] => [
      stroke[2 * i] ?? 0,
      stroke[2 * i + 1] ?? 0,
    ]),
  );
  const across = points.flatMap((stroke) => stroke.map(([x]) => x));
  const down = points.flatMap((stroke) => stroke.map(([, y]) => y));
  const [left, bottom] = [Math.min(...across), Math.max(...down)];
  const [wide, tall] = [Math.max(...across) - left || 1, bottom - Math.min(...down) || 1];
  const scale = Math.min(width / wide, (height * OVER_THE_LINE) / tall, MOST_SCALE);
  return points.map((stroke) => stroke.map(([x, y]) => [(x - left) * scale, height - (bottom - y) * scale]));
}

/** Points. Bigger would look out of place on a form, and smaller is hard to read. */
const MOST = 11;
export const MOST_SIGNATURE = 17;
const LEAST = 5;
const STEP = 0.5;
export const LINE = 1.18;
/** Between the words and the edge of their box. */
export const PADDING = 2;

/** The biggest size at which the words fit in their box. `isCut` says that they don't, even at the smallest. */
export function fit(
  text: string,
  font: Measured,
  { width, height, most = MOST }: { width: number; height: number; most?: number },
): { size: number; lines: string[]; isCut: boolean } {
  const room = Math.max(width - 2 * PADDING, 1);
  for (let size = Math.min(most, Math.max(height * 0.8, LEAST)); ; size -= STEP) {
    const lines = wrap(text, { font, size }, room);
    const isNarrow = lines.every((line) => font.widthOfTextAtSize(line, size) <= room);
    if (isNarrow && (lines.length === 1 || lines.length * size * LINE <= height)) {
      return { size, lines, isCut: false };
    }
    if (size <= LEAST) {
      const count = Math.max(1, Math.floor(height / (size * LINE)));
      return { size, lines: lines.slice(0, count), isCut: true };
    }
  }
}
