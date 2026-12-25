import fontkit from '@cantoo/fontkit';
import { PDFDocument, type PDFFont, type PDFPage, rgb } from '@cantoo/pdf-lib';
import type { Block, Paper } from './paper.ts';

/** TrueType files, because a PDF can't take the web's kind. They are in public/fonts. */
export interface PaperFonts {
  regular: ArrayBuffer;
  bold: ArrayBuffer;
  title: ArrayBuffer;
}

export const PAPER_FONT_PATHS: Record<keyof PaperFonts, string> = {
  regular: '/fonts/HankenGrotesk-Regular.ttf',
  bold: '/fonts/HankenGrotesk-Bold.ttf',
  title: '/fonts/Marcellus-Regular.ttf',
};

/** The fonts have no such letters, such as the ones of a Chinese name. */
export class LettersMissing extends Error {
  readonly letters: string;

  constructor(letters: string) {
    super(`The fonts can't draw ${letters}`);
    this.letters = letters;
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
  /** `top` is counted from the bottom of the page, the way a PDF does. */
  draw: (page: PDFPage, top: number) => void;
}

interface Type {
  font: PDFFont;
  size: number;
  line: number;
}

/** Breaks where the paper is full, and in the middle of a word only when that alone is too wide. */
function wrap(text: string, { font, size }: Type, width: number): string[] {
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
        let end = line.length - 1;
        while (end > 1 && !fits(line.slice(0, end))) end -= 1;
        lines.push(line.slice(0, end));
        line = line.slice(end);
      }
    }
    return [...lines, line];
  });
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

interface Fonts {
  regular: PDFFont;
  bold: PDFFont;
  title: PDFFont;
}

/** A stroke as the path of an SVG, which is what a PDF library draws. */
const pathOf = (stroke: readonly number[], scale: number): string =>
  Array.from({ length: Math.floor(stroke.length / 2) }, (_, i) => {
    const [x = 0, y = 0] = [stroke[2 * i], stroke[2 * i + 1]];
    return `${i === 0 ? 'M' : 'L'}${(x * scale).toFixed(2)} ${(y * scale).toFixed(2)}`;
  }).join(' ');

function piecesFor({ regular, bold, title }: Fonts, everyone: readonly SignedAs[]) {
  const body: Type = { font: regular, ...BODY };
  const strong: Type = { font: bold, ...BODY };
  const inTitle = new Set(title.getCharacterSet());
  /** The font of the headings has fewer letters than the other two, and none for a Vietnamese name. */
  const headingFont = (text: string): PDFFont =>
    [...text].every((letter) => inTitle.has(letter.codePointAt(0) ?? 0)) ? title : regular;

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

  const table = ({ head, rows }: Extract<Block, { kind: 'table' }>): Piece[] => {
    const first = head.length === 2 ? 0.7 : 0.26;
    const widths = head.map((_, i) => WIDTH * (i === 0 ? first : (1 - first) / (head.length - 1)));
    return [head, ...rows].flatMap((row, i): Piece[] => {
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
      case 'signatures':
        return signatures(block);
    }
  };

  return (paper: Paper): Piece[] => [titled(paper.title, false), ...paper.blocks.flatMap(ofBlock)];
}

/** Everything it says, to see whether the fonts have the letters for it. */
const wordsIn = (paper: Paper, signatures: readonly SignedAs[]): string =>
  JSON.stringify([paper, signatures]).replaceAll('\\n', ' ');

function requireLetters(words: string, { regular, bold }: Fonts): void {
  const known = [regular, bold].map((font) => new Set(font.getCharacterSet()));
  const missing = [...new Set(words)].filter((letter) =>
    known.some((letters) => !letters.has(letter.codePointAt(0) ?? 0)),
  );
  if (missing.length > 0) throw new LettersMissing(missing.join(''));
}

/** A clean file, without the date and address that a browser prints around a page. */
export async function paperPdf(
  paper: Paper,
  files: PaperFonts,
  signatures: readonly SignedAs[] = [],
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const embed = (file: ArrayBuffer) => pdf.embedFont(file, { subset: true });
  const fonts = {
    regular: await embed(files.regular),
    bold: await embed(files.bold),
    title: await embed(files.title),
  };
  requireLetters(wordsIn(paper, signatures), fonts);
  pdf.setTitle(paper.title);
  pdf.setLanguage('en-US');
  pdf.setCreator('ypuf');
  pdf.setProducer('ypuf');

  const pieces = piecesFor(fonts, signatures)(paper);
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
    }
    if (y !== top) y -= piece.gap;
    piece.draw(page, y);
    y -= piece.height;
  });

  const pages = pdf.getPages();
  pages.forEach((one, i) => {
    const words = `Page ${i + 1} of ${pages.length}`;
    const x = PAGE.width - MARGIN.side - fonts.regular.widthOfTextAtSize(words, SMALL);
    one.drawText(words, { x, y: MARGIN.bottom / 2, size: SMALL, font: fonts.regular, color: SOFT });
  });
  return pdf.save();
}
