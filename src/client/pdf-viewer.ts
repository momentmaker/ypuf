import type { PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import worker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { t } from '../shared/translate.ts';
import { ApiError } from './api.ts';
import { jpegOf } from './photos.ts';
import type { PageContent } from './suggest-boxes.ts';

export interface PdfPage {
  /** In points, the way it shows. */
  width: number;
  height: number;
  /** Fills the canvas. `cancel` is for when the page goes away before that. */
  draw: (canvas: HTMLCanvasElement, width: number) => { done: Promise<void>; cancel: () => void };
  /** A picture of it, with the longer side this many pixels long, and no bigger than it may be. */
  toJpeg: (longest: number, mostBytes: number) => Promise<Blob>;
  /** For people who can't see the picture of it. */
  text: () => Promise<string>;
  content: () => Promise<PageContent>;
}

export interface OpenPdf {
  pages: PdfPage[];
  close: () => void;
}

/** The viewer is large, so only the pages that show a PDF load it. */
const loadViewer = async () => {
  const viewer = await import('pdfjs-dist/legacy/build/pdf.mjs');
  viewer.GlobalWorkerOptions.workerSrc = worker;
  return viewer;
};

type Viewer = Awaited<ReturnType<typeof loadViewer>>;

async function read(url: string): Promise<Uint8Array> {
  const response = await fetch(url).catch(() => null);
  if (response?.ok) return new Uint8Array(await response.arrayBuffer());
  throw new ApiError('unavailable', t`The PDF didn’t load. Reload the page.`);
}

export const openPdf = async (url: string): Promise<OpenPdf> => openPdfFrom(await read(url));

export async function openPdfFrom(data: Uint8Array): Promise<OpenPdf> {
  const viewer = await loadViewer();
  const task = viewer.getDocument({
    data,
    useWasm: false,
    wasmUrl: '/pdfjs/wasm/',
    standardFontDataUrl: '/pdfjs/standard_fonts/',
    cMapUrl: '/pdfjs/cmaps/',
    // Its own warnings about odd files mean nothing to anyone here.
    verbosity: viewer.VerbosityLevel.ERRORS,
  });
  const pdf = await task.promise.catch((error: unknown) => {
    if (error instanceof viewer.PasswordException) {
      throw new ApiError(
        'invalid_input',
        t`This PDF opens with a password. Save a copy without one, and add that.`,
      );
    }
    if (error instanceof viewer.InvalidPDFException) {
      throw new ApiError('invalid_input', t`ypuf can’t read this PDF. Print it to a new PDF, and add that.`);
    }
    throw error;
  });
  const pages = await Promise.all(
    Array.from({ length: pdf.numPages }, async (_, i) => pageOf(viewer, await pdf.getPage(i + 1))),
  );
  return { pages, close: () => void task.destroy() };
}

/** How many pixels across. A small screen gets more than it shows, for whoever zooms in to read. */
const SHARP = { least: 1400, most: 2200 };

function pageOf(viewer: Viewer, page: PDFPageProxy): PdfPage {
  const { width, height } = page.getViewport({ scale: 1 });
  return {
    width,
    height,
    draw(canvas, shown) {
      const pixels = Math.min(Math.max(shown * window.devicePixelRatio, SHARP.least), SHARP.most);
      const viewport = page.getViewport({ scale: pixels / width });
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const drawing = page.render({ canvas, viewport });
      const done = drawing.promise.catch((error: unknown) => {
        if (!(error instanceof viewer.RenderingCancelledException)) throw error;
      });
      return { done, cancel: () => drawing.cancel() };
    },
    async toJpeg(longest, mostBytes) {
      const viewport = page.getViewport({ scale: longest / Math.max(width, height) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport }).promise;
      return jpegOf(canvas, mostBytes);
    },
    async text() {
      const { items } = await page.getTextContent();
      return items.map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '')).join('');
    },
    content: () => contentOf(viewer, page),
  };
}

type Matrix = readonly number[];

/** What `inner` does first, and then `outer`. */
const both = (outer: Matrix, inner: Matrix): Matrix => {
  const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = outer;
  const [g = 1, h = 0, i = 0, j = 1, k = 0, l = 0] = inner;
  return [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
};

const move = ([a = 1, b = 0, c = 0, d = 1, e = 0, f = 0]: Matrix, x: number, y: number) => ({
  x: a * x + c * y + e,
  y: b * x + d * y + f,
});

/** How many numbers follow each step of a path: move, line, curve, short curve, close. */
const NUMBERS_IN = [2, 2, 6, 4, 0];
const MOVE = 0;

/** Each part of a path that starts anew, as the points it goes through. */
function partsOf(path: ArrayLike<number>): [number, number][][] {
  const parts: [number, number][][] = [];
  for (let i = 0; i < path.length; ) {
    const step = path[i] ?? MOVE;
    const count = NUMBERS_IN[step] ?? 0;
    if (step === MOVE) parts.push([]);
    if (count > 0) parts.at(-1)?.push([path[i + count - 1] ?? 0, path[i + count] ?? 0]);
    i += 1 + count;
  }
  return parts;
}

const THIN = 2.5;
const SQUARE = { least: 6, most: 18, off: 3 };

async function contentOf(viewer: Viewer, page: PDFPageProxy): Promise<PageContent> {
  const viewport = page.getViewport({ scale: 1 });
  const [{ items }, notes, { fnArray, argsArray }] = await Promise.all([
    page.getTextContent(),
    page.getAnnotations(),
    page.getOperatorList(),
  ]);
  const content: PageContent = {
    width: viewport.width,
    height: viewport.height,
    words: items.flatMap((item) => {
      if (!('str' in item) || item.str.trim() === '') return [];
      const [, slope = 0] = both(viewport.transform, item.transform);
      if (Math.abs(slope) > 1) return [];
      const at = move(viewport.transform, item.transform[4], item.transform[5]);
      return [{ text: item.str, ...at, width: item.width, size: item.height }];
    }),
    rules: [],
    uprights: [],
    squares: [],
    fields: notes.flatMap(({ fieldName, fieldType, checkBox, radioButton, rect }) => {
      if (typeof fieldName !== 'string' || !['Tx', 'Btn', 'Ch', 'Sig'].includes(fieldType)) return [];
      const one = move(viewport.transform, rect[0], rect[1]);
      const other = move(viewport.transform, rect[2], rect[3]);
      const isTick = Boolean(checkBox || radioButton);
      const area = {
        x: Math.min(one.x, other.x),
        y: Math.min(one.y, other.y),
        width: Math.abs(other.x - one.x),
        height: Math.abs(other.y - one.y),
      };
      // A digital signature can be a field without any room, which nobody sees.
      return area.width < THIN || area.height < THIN ? [] : [{ name: fieldName, isTick, ...area }];
    }),
  };

  let matrix: Matrix = viewport.transform;
  const before: Matrix[] = [];
  const { OPS } = viewer;
  // A form field draws itself, and is known by its place already.
  let isInField = false;
  fnArray.forEach((step, i) => {
    const args = argsArray[i];
    if (step === OPS.beginAnnotation || step === OPS.endAnnotation) isInField = step === OPS.beginAnnotation;
    else if (step === OPS.save) before.push(matrix);
    else if (step === OPS.restore || step === OPS.paintFormXObjectEnd) matrix = before.pop() ?? matrix;
    else if (step === OPS.transform) matrix = both(matrix, args);
    else if (step === OPS.paintFormXObjectBegin) {
      before.push(matrix);
      if (args?.[0]) matrix = both(matrix, args[0]);
    } else if (step === OPS.constructPath && !isInField && args?.[1]?.[0]) {
      for (const part of partsOf(args[1][0]))
        noteShape(
          content,
          part.map(([x, y]) => move(matrix, x, y)),
        );
    }
  });
  return content;
}

/** A line, or a small square, that somebody drew for others to fill in. */
function noteShape({ rules, uprights, squares }: PageContent, points: { x: number; y: number }[]): void {
  if (points.length < 2) return;
  const [across, down] = [points.map(({ x }) => x), points.map(({ y }) => y)];
  const [x, y] = [Math.min(...across), Math.min(...down)];
  const [width, height] = [Math.max(...across) - x, Math.max(...down) - y];
  if (height <= THIN && width > THIN) rules.push({ x, y: y + height, width });
  else if (width <= THIN) uprights.push({ x, y, height });
  else if (Math.abs(width - height) <= SQUARE.off && width >= SQUARE.least && width <= SQUARE.most) {
    if (!squares.some((one) => Math.abs(one.x - x) < THIN && Math.abs(one.y - y) < THIN)) {
      squares.push({ x, y, width, height });
    }
  } else {
    // A frame has a line going down on either side.
    uprights.push({ x, y, height }, { x: x + width, y, height });
  }
}
