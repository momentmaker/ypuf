import fontkit from '@cantoo/fontkit';
import { PDFDocument, type PDFFont, type PDFImage, type PDFPage, rgb } from '@cantoo/pdf-lib';
import { wrap } from './fit.ts';
import type { PaperFonts } from './font-paths.ts';
import type { Block, Paper, PaperPhoto, Sides } from './paper.ts';

/** The fonts have no such letters, such as the ones of a Chinese name. */
export class LettersMissing extends Error {
  readonly letters: string;

  constructor(letters: string) {
    super(`The fonts can't draw ${letters}`);
    this.letters = letters;
  }
}

/** A photo on the paper is gone, or can't be opened. */
export class PhotoMissing extends Error {
  readonly room: string;

  constructor(room: string) {
    super(`A photo of ${room} can't be opened`);
    this.room = room;
  }
}

/** US Letter, in points. */
const PAGE = { width: 612, height: 792 };
const MARGIN = { side: 60, top: 58, bottom: 64 };
const WIDTH = PAGE.width - 2 * MARGIN.side;
const ROOM = PAGE.height - MARGIN.top - MARGIN.bottom;

const BODY = { size: 10.5, line: 15 };
const HEADING = { size: 13, line: 17 };
const TITLE = { size: 23, line: 28 };
const SMALL = 8;
const LIST_INDENT = 14;
const BOX_INDENT = 28;
const LABEL_SHARE = 0.36;
const CELL = { side: 7, top: 6 };
const WRITING_LINE = 24;
const SIGNATURE = { height: 35, date: 0.3, gap: 18 };
/** How wide a drawn signature is on the paper. The pad is 0.3 times as high. */
const DRAWN_WIDTH = 104;
const TYPED_SIZE = 17;
/** Two beside each other, each as large as fits into a square. */
const PHOTO = { across: 2, gap: 12, caption: 14 };
const PHOTO_SIDE = (WIDTH - PHOTO.gap) / PHOTO.across;

const INK = rgb(0.1, 0.1, 0.12);
const LINE = rgb(0.6, 0.6, 0.64);
const SOFT = rgb(0.36, 0.36, 0.4);

/** Somebody's signature, for every line with their name. */
export interface SignedAs {
  name: string;
  role: string;
  typedName: string;
  /** How they drew it, as in src/shared/signing.ts. Null when they only typed it. */
  strokes: readonly (readonly number[])[] | null;
  signedOn: string;
}

/** Something that stays on one page. */
interface Piece {
  /** Above it, unless it's the first on a page. */
  gap: number;
  height: number;
  /** A heading never ends a page, and a short list stays whole. */
  staysWithNext?: boolean;
  startsPage?: boolean;
  /** Comes again above it when it starts a page. */
  head?: Piece;
  /** `top` is counted from the bottom of the page, the way a PDF does. */
  draw: (page: PDFPage, top: number) => void;
}

interface Type {
  font: PDFFont;
  size: number;
  line: number;
}

/** With this many facts or fewer, they stay on one page. */
const SHORT_LIST = 7;

/** As many as fit on one page below the head of a table. */
const MOST_LINES = Math.floor((ROOM - 4 * BODY.line) / BODY.line);

/** Cells beside each other, cut at the same height when one of them is longer than a page. */
function inParts(cells: string[][]): string[][][] {
  const longest = Math.max(...cells.map((lines) => lines.length));
  return Array.from({ length: Math.ceil(longest / MOST_LINES) }, (_, i) =>
    cells.map((lines) => lines.slice(i * MOST_LINES, (i + 1) * MOST_LINES)),
  );
}

export interface Fonts {
  regular: PDFFont;
  bold: PDFFont;
  title: PDFFont;
  /** The font of the headings has fewer letters than the other two, and none for a Vietnamese name. */
  headingFont: (text: string) => PDFFont;
}

export async function embedFonts(pdf: PDFDocument, files: PaperFonts): Promise<Fonts> {
  const embed = (file: ArrayBuffer) => pdf.embedFont(file, { subset: true });
  const regular = await embed(files.regular);
  const title = await embed(files.title);
  const inTitle = new Set(title.getCharacterSet());
  return {
    regular,
    bold: await embed(files.bold),
    title,
    headingFont: (text) =>
      [...text].every((letter) => inTitle.has(letter.codePointAt(0) ?? 0)) ? title : regular,
  };
}

/** A stroke as the path of an SVG, which is what a PDF library draws. */
const pathOf = (stroke: readonly number[], scale: number): string =>
  Array.from({ length: Math.floor(stroke.length / 2) }, (_, i) => {
    const [x = 0, y = 0] = [stroke[2 * i], stroke[2 * i + 1]];
    return `${i === 0 ? 'M' : 'L'}${(x * scale).toFixed(2)} ${(y * scale).toFixed(2)}`;
  }).join(' ');

type Images = ReadonlyMap<string, PDFImage>;

function piecesFor({ regular, bold, headingFont }: Fonts, everyone: readonly SignedAs[], images: Images) {
  const body: Type = { font: regular, ...BODY };
  const strong: Type = { font: bold, ...BODY };

  const write = (page: PDFPage, lines: string[], type: Type, x: number, top: number) => {
    lines.forEach((line, i) => {
      const y = top - i * type.line - type.size;
      if (line !== '') page.drawText(line, { x, y, size: type.size, font: type.font, color: INK });
    });
  };
  const rule = (page: PDFPage, x: number, y: number, width: number, color = LINE) =>
    page.drawLine({ start: { x, y }, end: { x: x + width, y }, thickness: 0.6, color });

  const titled = (text: string, startsPage: boolean): Piece => {
    const type = { font: headingFont(text), ...TITLE };
    const lines = wrap(text, type, WIDTH);
    return {
      gap: 0,
      height: lines.length * TITLE.line + 8,
      staysWithNext: true,
      startsPage,
      draw: (page, top) => write(page, lines, type, MARGIN.side, top),
    };
  };

  /** One that is longer than a whole page goes on, line by line. */
  const paragraph = (text: string, type: Type, gap: number, before?: { mark: string; indent: number }) => {
    const { mark = '', indent = 0 } = before ?? {};
    const lines = wrap(text, type, WIDTH - indent);
    const part = (some: string[], isFirst: boolean): Piece => ({
      gap: isFirst ? gap : 0,
      height: some.length * type.line,
      draw(page, top) {
        if (isFirst && mark) write(page, [mark], type, MARGIN.side, top);
        write(page, some, type, MARGIN.side + indent, top);
        if (type !== strong) return;
        some.forEach((line, i) => {
          const y = top - i * type.line - type.size - 1.6;
          rule(page, MARGIN.side + indent, y, type.font.widthOfTextAtSize(line, type.size), INK);
        });
      },
    });
    return lines.length * type.line > ROOM
      ? lines.map((line, i) => part([line], i === 0))
      : [part(lines, true)];
  };

  const fact = ([label, value]: [string, string], i: number, rows: [string, string][]): Piece[] => {
    const left = WIDTH * LABEL_SHARE;
    const cells = [wrap(label, body, left - 12), wrap(value, strong, WIDTH - left)];
    return inParts(cells).map(([labels = [], values = []], part) => {
      const height = Math.max(labels.length, values.length) * BODY.line + 5;
      return {
        gap: part > 0 ? 0 : i === 0 ? 8 : 3,
        height,
        staysWithNext: rows.length <= SHORT_LIST && i < rows.length - 1,
        draw(page, top) {
          write(page, labels, body, MARGIN.side, top);
          write(page, values, strong, MARGIN.side + left, top);
          rule(page, MARGIN.side + left, top - height + 1, WIDTH - left);
        },
      };
    });
  };

  const table = ({ head, rows, shares }: Extract<Block, { kind: 'table' }>): Piece[] => {
    const first = head.length === 2 ? 0.7 : 0.26;
    const usual = head.map((_, i) => (i === 0 ? first : (1 - first) / (head.length - 1)));
    const widths = (shares ?? usual).map((share) => WIDTH * share);
    const [top, ...others] = [head, ...rows].flatMap((row, i): Piece[] => {
      const typeOf = (column: number) => (i === 0 || column === 0 ? strong : body);
      const cells = row.map((cell, column) =>
        wrap(cell, typeOf(column), (widths[column] ?? 0) - 2 * CELL.side),
      );
      return inParts(cells).map((some, part) => {
        const height = Math.max(...some.map((lines) => lines.length)) * BODY.line + 2 * CELL.top;
        return {
          gap: i === 0 && part === 0 ? 10 : 0,
          height,
          staysWithNext: i === 0,
          draw(page, top) {
            let x = MARGIN.side;
            some.forEach((lines, column) => {
              const width = widths[column] ?? 0;
              page.drawRectangle({ x, y: top - height, width, height, borderColor: LINE, borderWidth: 0.6 });
              write(page, lines, typeOf(column), x + CELL.side, top - CELL.top);
              x += width;
            });
          },
        };
      });
    });
    return top ? [top, ...others.map((piece) => ({ ...piece, head: top }))] : [];
  };

  const putSignature = (page: PDFPage, { strokes, typedName }: SignedAs, x: number, y: number) => {
    if (strokes === null) {
      page.drawText(typedName, { x, y: y + 5, size: TYPED_SIZE, font: headingFont(typedName), color: INK });
      return;
    }
    const scale = DRAWN_WIDTH / 1000;
    for (const stroke of strokes) {
      page.drawSvgPath(pathOf(stroke, scale), {
        x,
        y: y + DRAWN_WIDTH * 0.3 + 1,
        borderColor: INK,
        borderWidth: 1.1,
      });
    }
  };

  /** All of them on the same page when they fit on one, so that nobody signs apart from the others. */
  const signatures = ({ people }: Extract<Block, { kind: 'signatures' }>): Piece[] => {
    const date = WIDTH * SIGNATURE.date;
    const sign = WIDTH - date - SIGNATURE.gap;
    const each = people.map(({ name, role }): Piece => {
      const who = wrap(name ? `${name}, ${role}` : role, body, sign);
      return {
        gap: 0,
        height: SIGNATURE.height + who.length * BODY.line,
        draw(page, top) {
          const y = top - SIGNATURE.height + 2;
          rule(page, MARGIN.side, y, sign, INK);
          rule(page, MARGIN.side + sign + SIGNATURE.gap, y, date, INK);
          const signed = everyone.find((one) => one.name === name && one.role === role);
          if (signed) {
            putSignature(page, signed, MARGIN.side + 4, y);
            write(page, [signed.signedOn], body, MARGIN.side + sign + SIGNATURE.gap, y + BODY.line + 1);
          }
          write(page, who, body, MARGIN.side, y - 2);
          write(page, ['Date'], body, MARGIN.side + sign + SIGNATURE.gap, y - 2);
        },
      };
    });
    const height = each.reduce((sum, piece) => sum + piece.height, 0);
    if (height > ROOM) return each;
    return [
      {
        gap: 8,
        height,
        draw(page, top) {
          let y = top;
          for (const piece of each) {
            piece.draw(page, y);
            y -= piece.height;
          }
        },
      },
    ];
  };

  const room = (lines: number): Piece[] =>
    Array.from({ length: lines }, () => ({
      gap: 0,
      height: WRITING_LINE,
      draw: (page, top) => rule(page, MARGIN.side, top - WRITING_LINE + 2, WIDTH),
    }));

  /** Null leaves its place empty. */
  const photoRow = (photos: (PaperPhoto | null)[]): Piece => {
    const shown = photos.map((photo) => {
      const image = photo && images.get(photo.id);
      const size = image?.scaleToFit(PHOTO_SIDE, PHOTO_SIDE) ?? { width: 0, height: 0 };
      return { words: photo?.words, image, ...size };
    });
    const tallest = Math.max(...shown.map(({ height }) => height));
    return {
      gap: 8,
      height: tallest + PHOTO.caption,
      draw(page, top) {
        shown.forEach(({ words, image, width, height }, i) => {
          const x = MARGIN.side + i * (PHOTO_SIDE + PHOTO.gap);
          if (words === undefined) return;
          if (image) page.drawImage(image, { x, y: top - height, width, height });
          const caption = image ? words : `This photo is gone. ${words}`;
          page.drawText(caption, { x, y: top - height - 10, size: SMALL, font: regular, color: SOFT });
        });
      },
    };
  };

  const photoRows = (photos: PaperPhoto[]): Piece[] =>
    Array.from({ length: Math.ceil(photos.length / PHOTO.across) }, (_, i) =>
      photoRow(photos.slice(i * PHOTO.across, (i + 1) * PHOTO.across)),
    );

  const inTwo = (texts: string[], type: Type, gap: number, staysWithNext: boolean): Piece[] =>
    inParts(texts.map((text) => wrap(text, type, PHOTO_SIDE))).map((columns, part, { length }) => ({
      gap: part === 0 ? gap : 0,
      height: Math.max(...columns.map((lines) => lines.length)) * type.line,
      staysWithNext: staysWithNext && part === length - 1,
      draw: (page, top) =>
        columns.forEach((lines, i) => {
          write(page, lines, type, MARGIN.side + i * (PHOTO_SIDE + PHOTO.gap), top);
        }),
    }));

  const beside = ({ about, sides }: Sides): Piece[] => {
    const rows = Math.max(...sides.map(({ photos }) => photos.length));
    const titles = (before: string) =>
      inTwo(
        sides.map(({ title }) => `${before}${title}`),
        strong,
        8,
        true,
      );
    const [again] = titles(`${about}: `);
    return [
      ...titles(''),
      ...(sides.some(({ text }) => text !== '')
        ? inTwo(
            sides.map(({ text }) => text),
            body,
            2,
            rows > 0,
          )
        : []),
      ...Array.from(
        { length: rows },
        (_, i): Piece => ({
          ...photoRow(sides.map(({ photos }) => photos[i] ?? null)),
          ...(again && { head: again }),
        }),
      ),
    ];
  };

  const heading = (text: string): Piece => {
    const type = { font: headingFont(text), ...HEADING };
    const lines = wrap(text, type, WIDTH);
    return {
      gap: 16,
      height: lines.length * HEADING.line,
      staysWithNext: true,
      draw: (page, top) => write(page, lines, type, MARGIN.side, top),
    };
  };

  const ofBlock = (block: Block): Piece[] => {
    switch (block.kind) {
      case 'page':
        return [titled(block.title, true)];
      case 'heading':
        return [heading(block.text)];
      case 'text':
        return paragraph(block.text, body, 6);
      case 'legal':
        return paragraph(block.text, strong, 6);
      case 'list':
        return block.items.flatMap((item) => paragraph(item, body, 4, { mark: '•', indent: LIST_INDENT }));
      case 'boxes':
        return block.items.flatMap(({ text, isTicked }) =>
          paragraph(text, body, 5, { mark: isTicked ? '( X )' : '(    )', indent: BOX_INDENT }),
        );
      case 'facts':
        return block.rows.flatMap(fact);
      case 'table':
        return table(block);
      case 'room':
        return room(block.lines);
      case 'photos':
        return photoRows(block.photos);
      case 'sides':
        return beside(block);
      case 'signatures':
        return signatures(block);
    }
  };

  return (paper: Paper): Piece[] => [titled(paper.title, false), ...paper.blocks.flatMap(ofBlock)];
}

/** Everything it says, to see whether the fonts have the letters for it. */
const wordsIn = (paper: Paper, signatures: readonly SignedAs[]): string =>
  JSON.stringify([paper, signatures]).replaceAll('\\n', ' ');

export function missingLetters(words: string, { regular, bold }: Fonts): string {
  const known = [regular, bold].map((font) => new Set(font.getCharacterSet()));
  return [...new Set(words)]
    .filter((letter) => known.some((letters) => !letters.has(letter.codePointAt(0) ?? 0)))
    .join('');
}

export function requireLetters(words: string, fonts: Fonts): void {
  const missing = missingLetters(words, fonts);
  if (missing !== '') throw new LettersMissing(missing);
}

/** A damaged photo is left out, like one that is gone. */
async function embedPhotos(pdf: PDFDocument, photos: ReadonlyMap<string, Uint8Array>): Promise<Images> {
  const images = new Map<string, PDFImage>();
  for (const [id, bytes] of photos) {
    const embed = bytes[0] === 0xff ? pdf.embedJpg(bytes) : pdf.embedPng(bytes);
    const image = await embed.catch(() => null);
    if (image) images.set(id, image);
  }
  return images;
}

interface PdfOptions {
  isNumbered?: boolean;
  /** Each photo on the paper by its id, as a JPEG or a PNG. */
  photos?: ReadonlyMap<string, Uint8Array>;
  /** Before a paper goes out. Once everyone has signed, it has to be finished, whatever is gone by then. */
  needsPhotos?: boolean;
}

function requirePhotos({ blocks }: Paper, images: Images): void {
  const isMissing = ({ id }: PaperPhoto) => !images.has(id);
  for (const block of blocks) {
    if (block.kind === 'photos' && block.photos.some(isMissing)) throw new PhotoMissing(block.room);
    if (block.kind === 'sides' && block.sides.some(({ photos }) => photos.some(isMissing))) {
      throw new PhotoMissing(block.about);
    }
  }
}

/** A clean file, without the date and address that a browser prints around a page. */
export async function paperPdf(
  paper: Paper,
  files: PaperFonts,
  signatures: readonly SignedAs[] = [],
  { isNumbered = true, photos = new Map(), needsPhotos = false }: PdfOptions = {},
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const fonts = await embedFonts(pdf, files);
  requireLetters(wordsIn(paper, signatures), fonts);
  pdf.setTitle(paper.title);
  pdf.setLanguage('en-US');
  pdf.setCreator('ypuf');
  pdf.setProducer('ypuf');

  const images = await embedPhotos(pdf, photos);
  if (needsPhotos) requirePhotos(paper, images);
  const pieces = piecesFor(fonts, signatures, images)(paper);
  const top = PAGE.height - MARGIN.top;
  let page = pdf.addPage([PAGE.width, PAGE.height]);
  let y = top;
  pieces.forEach((piece, i) => {
    const isFirst = y === top;
    let needed = piece.gap + piece.height;
    for (let at = i; pieces[at]?.staysWithNext && pieces[at + 1]; at += 1) {
      needed += (pieces[at + 1]?.gap ?? 0) + (pieces[at + 1]?.height ?? 0);
    }
    if (!isFirst && (piece.startsPage || y - Math.min(needed, ROOM) < MARGIN.bottom)) {
      page = pdf.addPage([PAGE.width, PAGE.height]);
      y = top;
      piece.head?.draw(page, y);
      y -= piece.head?.height ?? 0;
    }
    if (y !== top) y -= piece.gap;
    piece.draw(page, y);
    y -= piece.height;
  });

  const pages = isNumbered ? pdf.getPages() : [];
  pages.forEach((one, i) => {
    const words = `Page ${i + 1} of ${pages.length}`;
    const x = PAGE.width - MARGIN.side - fonts.regular.widthOfTextAtSize(words, SMALL);
    one.drawText(words, { x, y: MARGIN.bottom / 2, size: SMALL, font: fonts.regular, color: SOFT });
  });
  return pdf.save();
}
