import fontkit from '@cantoo/fontkit';
import { PDFDocument, type PDFFont, type PDFPage, rgb } from '@cantoo/pdf-lib';
import { PAGE_PARTS } from '../own-papers.ts';
import type { PaperFonts } from './font-paths.ts';
import { flatten, open, PdfProblem, shownPart, spotOn } from './own-pdf.ts';
import type { Paper, PdfPaper } from './paper.ts';
import { embedFonts, type Fonts, LettersMissing, missingLetters, paperPdf } from './pdf.ts';

const LETTER = { width: 612, height: 792 };
const MARGIN = 48;
const SOFT = rgb(0.36, 0.36, 0.4);
/** What stands at the bottom of each page, on a page as wide as a US Letter. */
const FOOT = { height: 30, size: 8.5, up: 13, side: 36 };

/** A part of the file, behind a letter that people in court can call it by. */
export interface Exhibit {
  title: string;
  files: ExhibitFile[];
}

/** A line of what is in the file. */
export interface Contents {
  letter: string;
  title: string;
  page: number;
}

export interface ExhibitFile {
  bytes: Uint8Array;
  /** ypuf drew it, so its bottom margin is empty. */
  isOurs: boolean;
}

const MARK = '[?]';

/** A mark where the fonts have no letter, because a gap that nobody sees would look like tampering. */
function withMarks(words: string, missing: string): string {
  const letters = new Set(missing);
  let marked = '';
  let isInGap = false;
  for (const letter of words) {
    const isMissing = letters.has(letter);
    if (!isMissing) marked += letter;
    else if (!isInGap) marked += MARK;
    isInGap = isMissing;
  }
  return marked;
}

export interface DrawnPaper {
  bytes: Uint8Array;
  /** Some of its letters are only marks. */
  hasMarks: boolean;
}

/** A paper without page numbers, for whatever somebody wrote in it. */
export async function drawPaper(
  paper: PdfPaper,
  files: PaperFonts,
  photos?: ReadonlyMap<string, Uint8Array>,
): Promise<DrawnPaper> {
  const draw = (one: PdfPaper) => paperPdf(one, files, [], { isNumbered: false, ...(photos && { photos }) });
  try {
    return { bytes: await draw(paper), hasMarks: false };
  } catch (error) {
    if (!(error instanceof LettersMissing)) throw error;
    const marked = JSON.parse(withMarks(JSON.stringify(paper), error.letters)) as PdfPaper;
    return { bytes: await draw(marked), hasMarks: true };
  }
}

function hasSize(page: PDFPage): boolean {
  try {
    const { width, height } = shownPart(page);
    return width > 0 && height > 0;
  } catch {
    return false;
  }
}

/** An uploaded PDF, made ready to go into another one. Throws a PdfProblem when it can't. */
export async function readyToBind(bytes: Uint8Array, files: PaperFonts): Promise<Uint8Array> {
  const pdf = await open(bytes);
  if (!pdf.getPages().every(hasSize)) throw new PdfProblem('A page of this PDF doesn’t say how big it is.');
  pdf.registerFontkit(fontkit);
  flatten(pdf, await embedFonts(pdf, files));
  return pdf.save();
}

/** Each picture on a page of its own, as large as it fits. */
export async function picturesPdf(pictures: readonly Uint8Array[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  for (const bytes of pictures) {
    const image = await (bytes[0] === 0xff ? pdf.embedJpg(bytes) : pdf.embedPng(bytes));
    const page = pdf.addPage([LETTER.width, LETTER.height]);
    const { width, height } = image.scaleToFit(LETTER.width - 2 * MARGIN, LETTER.height - 2 * MARGIN);
    page.drawImage(image, { x: (LETTER.width - width) / 2, y: (LETTER.height - height) / 2, width, height });
  }
  return pdf.save();
}

/** Makes the page a little longer where its bottom shows, so that nothing on it gets covered. */
function addFoot(page: PDFPage, height: number): void {
  const { left, bottom, width, height: tall } = shownPart(page);
  const angle = ((page.getRotation().angle % 360) + 360) % 360;
  const isOnSide = angle === 90 || angle === 270;
  const box = {
    x: angle === 270 ? left - height : left,
    y: angle === 0 ? bottom - height : bottom,
    width: isOnSide ? width + height : width,
    height: isOnSide ? tall : tall + height,
  };
  page.setMediaBox(box.x, box.y, box.width, box.height);
  page.setCropBox(box.x, box.y, box.width, box.height);
}

function cut(words: string, font: PDFFont, size: number, most: number): string {
  if (font.widthOfTextAtSize(words, size) <= most) return words;
  let letters = [...words];
  while (letters.length > 0 && font.widthOfTextAtSize(`${letters.join('')}…`, size) > most) {
    letters = letters.slice(0, -1);
  }
  return `${letters.join('').trimEnd()}…`;
}

function stamp(page: PDFPage, [left, right]: [string, string], isOurs: boolean, { regular }: Fonts): void {
  const before = shownPart(page);
  const isTurned = page.getRotation().angle % 180 !== 0;
  // A scan can be ten times as wide as the paper it came from.
  const scale = (isTurned ? before.height : before.width) / LETTER.width;
  if (!isOurs) addFoot(page, FOOT.height * scale);
  const { width, height } = shownPart(page);
  const tall = isTurned ? width : height;
  const share = (FOOT.height * scale * PAGE_PARTS) / tall;
  const spot = spotOn(page, { page: 0, x: 0, y: PAGE_PARTS - share, w: PAGE_PARTS, h: share });
  if (!isOurs) {
    // Whatever was cut off there would show again.
    const [one, other] = [spot.at(0, 0), spot.at(spot.width, spot.height)];
    page.drawRectangle({
      x: Math.min(one.x, other.x),
      y: Math.min(one.y, other.y),
      width: Math.abs(one.x - other.x),
      height: Math.abs(one.y - other.y),
      color: rgb(1, 1, 1),
    });
  }
  const size = FOOT.size * scale;
  const down = spot.height - FOOT.up * scale;
  const write = (words: string, x: number) =>
    page.drawText(words, { ...spot.at(x, down), size, font: regular, color: SOFT, rotate: spot.turn });
  const side = FOOT.side * scale;
  const rightAt = spot.width - side - regular.widthOfTextAtSize(right, size);
  write(cut(left, regular, size, rightAt - 2 * side), side);
  write(right, rightAt);
}

/** A to Z, then AA. */
const letterOf = (i: number): string =>
  i < 26 ? String.fromCharCode(65 + i) : `${letterOf(Math.floor(i / 26) - 1)}${letterOf(i % 26)}`;

interface Binding {
  title: string;
  /** The first page. It's drawn more than once, because how long it is moves everything behind it. */
  cover: (contents: Contents[], hasMarks: boolean) => Paper;
  exhibits: readonly Exhibit[];
  /** Somewhere in the exhibits is a mark for a letter. */
  hasMarks: boolean;
}

/** One PDF with a first page that says what is in it, and with a page number on every page. */
export async function bindPdf(
  { title, cover, exhibits, hasMarks }: Binding,
  files: PaperFonts,
): Promise<{ bytes: Uint8Array; pages: number }> {
  const bound = await PDFDocument.create();
  bound.registerFontkit(fontkit);
  const fonts = await embedFonts(bound, files);
  // A name without a single letter that shows says nothing.
  const nameOf = (words: string) => {
    const marked = withMarks(words, missingLetters(words, fonts));
    return marked.replaceAll(MARK, '').trim() === '' ? 'Paper' : words;
  };

  const load = (bytes: Uint8Array) => PDFDocument.load(bytes, { updateMetadata: false });
  const parts = await Promise.all(
    exhibits.map(async ({ title: name, files: own }, i) => {
      const pdfs = await Promise.all(
        own.map(async ({ bytes, isOurs }) => ({ isOurs, pdf: await load(bytes) })),
      );
      const pages = pdfs.reduce((sum, { pdf }) => sum + pdf.getPageCount(), 0);
      return { letter: letterOf(i), title: nameOf(name), pdfs, pages };
    }),
  );
  const drawCover = async (length: number): Promise<PDFDocument> => {
    let page = length + 1;
    const contents = parts.map(({ letter, title: name, pages }) => {
      const line = { letter, title: name, page };
      page += pages;
      return line;
    });
    const first = await drawPaper(cover(contents, hasMarks), files);
    if (hasMarks || !first.hasMarks) return load(first.bytes);
    return load((await drawPaper(cover(contents, true), files)).bytes);
  };
  const front = await drawCover((await drawCover(1)).getPageCount());

  bound.setTitle(title);
  bound.setLanguage('en-US');
  bound.setCreator('ypuf');
  bound.setProducer('ypuf');
  const total = front.getPageCount() + parts.reduce((sum, { pages }) => sum + pages, 0);
  const add = async (pdf: PDFDocument, words: string, isOurs: boolean) => {
    const label = withMarks(words, missingLetters(words, fonts));
    for (const page of await bound.copyPages(pdf, pdf.getPageIndices())) {
      const number = bound.getPageCount() + 1;
      stamp(bound.addPage(page), [label, `Page ${number} of ${total}`], isOurs, fonts);
    }
  };
  await add(front, title, true);
  for (const { letter, title: name, pdfs } of parts) {
    for (const { pdf, isOurs } of pdfs) await add(pdf, `Exhibit ${letter}: ${name}`, isOurs);
  }
  return { bytes: await bound.save(), pages: total };
}
