import { t } from '../../shared/translate.ts';
import type { YearLine } from '../../shared/year.ts';
import { HEIGHT, WIDTH } from './picture-layout.ts';

const DISPLAY = 'Marcellus';
const PLAIN = '"Hanken Grotesk Variable"';
const LEFT = 78;
const INK = '#ffffff';
const SOFT = '#c3cfea';

export interface YearWords {
  year: number;
  lines: YearLine[];
  /** At the bottom, across from the address of the site. */
  note: string | null;
}

function write(
  context: CanvasRenderingContext2D,
  words: string,
  { x = LEFT, y, font, color }: { x?: number; y: number; font: string; color: string },
): void {
  context.font = font;
  context.fillStyle = color;
  context.fillText(words, x, y);
}

function drawWords(context: CanvasRenderingContext2D, { year, lines, note }: YearWords): void {
  write(context, t`Lights out.`, { y: 190, font: `400 132px ${DISPLAY}`, color: INK });
  write(context, t`My street in ${year}`, { y: 270, font: `500 40px ${PLAIN}`, color: SOFT });
  lines.forEach(({ number, words }, i) => {
    const y = 462 + i * 184;
    write(context, number, { y, font: `400 100px ${DISPLAY}`, color: INK });
    write(context, words, { y: y + 50, font: `500 36px ${PLAIN}`, color: SOFT });
  });
  write(context, 'ypuf.com', { y: HEIGHT - 44, font: `400 40px ${DISPLAY}`, color: INK });
  if (note) {
    context.textAlign = 'right';
    write(context, note, { x: WIDTH - LEFT, y: HEIGHT - 46, font: `500 30px ${PLAIN}`, color: SOFT });
    context.textAlign = 'left';
  }
}

async function loadScene(scene: SVGSVGElement): Promise<HTMLImageElement> {
  const source = new Blob([new XMLSerializer().serializeToString(scene)], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(source);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Puts the street and the words on one picture. */
export async function drawYear(scene: SVGSVGElement, words: YearWords): Promise<Blob> {
  const [image] = await Promise.all([
    loadScene(scene),
    document.fonts.load(`400 100px ${DISPLAY}`),
    document.fonts.load(`500 40px ${PLAIN}`),
  ]);
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser can’t draw pictures');
  context.drawImage(image, 0, 0, WIDTH, HEIGHT);
  drawWords(context, words);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The picture is empty'))), 'image/png');
  });
}
