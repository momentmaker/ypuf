import fontkit from '@cantoo/fontkit';
import {
  degrees,
  EncryptedPDFError,
  PDFDocument,
  type PDFField,
  type PDFFont,
  PDFInvalidObject,
  PDFName,
  type PDFPage,
  PDFTextField,
  rgb,
} from '@cantoo/pdf-lib';
import { type FilledBox, initialsOf, type Mark, MOST_PAGES, PAGE_PARTS, type Place } from '../own-papers.ts';
import { fit, LINE, MOST_SIGNATURE, PADDING, placeStrokes } from './fit.ts';
import type { PaperFonts } from './font-paths.ts';
import type { Paper } from './paper.ts';
import { embedFonts, type Fonts, paperPdf, requireLetters, type SignedAs } from './pdf.ts';

const INK = rgb(0.07, 0.09, 0.32);
/** Why a PDF can't be used, in words for whoever added it. */
export class PdfProblem extends Error {}

export interface PdfCheck {
  pages: number;
  /** Its maker locked it against changes. */
  isLocked: boolean;
}

/** The library unlocks a PDF, but copies along its old table of contents, which still says that it's locked. */
function forgetLock({ context }: PDFDocument): void {
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFInvalidObject)) continue;
    const bytes = new Uint8Array(object.sizeInBytes());
    object.copyBytesInto(bytes, 0);
    if (new TextDecoder('latin1').decode(bytes).includes('/XRef')) context.delete(ref);
  }
}

async function open(bytes: Uint8Array): Promise<PDFDocument> {
  try {
    // Many forms are locked with an empty password, which every reader tries first.
    const pdf = await PDFDocument.load(bytes, { password: '', updateMetadata: false });
    forgetLock(pdf);
    if (pdf.getPageCount() > 0) return pdf;
    throw new Error('It has no pages');
  } catch (error) {
    const isSecret = error instanceof Error && error.message.includes('PASSWORD');
    throw new PdfProblem(
      isSecret
        ? 'This PDF opens with a password. Save a copy without one, and add that.'
        : 'ypuf can’t read this PDF. Print it to a new PDF, and add that.',
    );
  }
}

async function isLocked(bytes: Uint8Array): Promise<boolean> {
  try {
    await PDFDocument.load(bytes, { updateMetadata: false });
    return false;
  } catch (error) {
    return error instanceof EncryptedPDFError;
  }
}

export async function checkPdf(bytes: Uint8Array): Promise<PdfCheck> {
  const pdf = await open(bytes);
  const pages = pdf.getPageCount();
  if (pages > MOST_PAGES) throw new PdfProblem(`This PDF has more than ${MOST_PAGES} pages.`);
  return { pages, isLocked: await isLocked(bytes) };
}

export interface ReadablePdf {
  bytes: Uint8Array;
  pages: number;
  /** How many at the end were left out. */
  leftOut: number;
}

/** For a program that reads it: without a lock, and only as many pages as it looks at. */
export async function readablePdf(bytes: Uint8Array, mostPages: number): Promise<ReadablePdf> {
  const pdf = await open(bytes);
  const pages = pdf.getPageCount();
  const leftOut = Math.max(0, pages - mostPages);
  if (leftOut === 0 && !(await isLocked(bytes))) return { bytes, pages, leftOut };
  const copy = await PDFDocument.create({ updateMetadata: false });
  const kept = await copy.copyPages(pdf, pdf.getPageIndices().slice(0, mostPages));
  for (const page of kept) copy.addPage(page);
  return { bytes: await copy.save({ updateFieldAppearances: false }), pages, leftOut };
}

/** A box on the page as it shows, which can be turned or cut off, in the page's own points. */
interface Spot {
  width: number;
  height: number;
  /** Turns a point inside the box, from its top left corner, into one of the page. */
  at: (right: number, down: number) => { x: number; y: number };
  turn: ReturnType<typeof degrees>;
}

/** Readers only show what is on the page, even when its crop box says more. */
function shownPart(page: PDFPage): { left: number; bottom: number; width: number; height: number } {
  const [crop, media] = [page.getCropBox(), page.getMediaBox()];
  const [left, bottom] = [Math.max(crop.x, media.x), Math.max(crop.y, media.y)];
  const right = Math.min(crop.x + crop.width, media.x + media.width);
  const top = Math.min(crop.y + crop.height, media.y + media.height);
  if (right <= left || top <= bottom) {
    return { left: media.x, bottom: media.y, width: media.width, height: media.height };
  }
  return { left, bottom, width: right - left, height: top - bottom };
}

function spotOn(page: PDFPage, { x, y, w, h }: Place): Spot {
  const { left, bottom, width, height } = shownPart(page);
  const angle = ((page.getRotation().angle % 360) + 360) % 360;
  const [across, tall] = angle % 180 === 0 ? [width, height] : [height, width];
  const [startX, startY] = [(x / PAGE_PARTS) * across, (y / PAGE_PARTS) * tall];
  return {
    width: (w / PAGE_PARTS) * across,
    height: (h / PAGE_PARTS) * tall,
    turn: degrees(angle),
    at(right, down) {
      const [sx, sy] = [startX + right, startY + down];
      if (angle === 90) return { x: left + sy, y: bottom + sx };
      if (angle === 180) return { x: left + width - sx, y: bottom + sy };
      if (angle === 270) return { x: left + width - sy, y: bottom + height - sx };
      return { x: left + sx, y: bottom + height - sy };
    },
  };
}

/** On the bottom of the box, where a form has its line. Says whether all of it fits. */
function write(page: PDFPage, place: Place, text: string, font: PDFFont, most?: number): boolean {
  const spot = spotOn(page, place);
  const { size, lines, isCut } = fit(text, font, { ...spot, ...(most && { most }) });
  lines.forEach((line, i) => {
    const down = spot.height - PADDING - (lines.length - 1 - i) * size * LINE;
    page.drawText(line, { ...spot.at(PADDING, down), size, font, color: INK, rotate: spot.turn });
  });
  return !isCut;
}

function tick(page: PDFPage, place: Place, font: PDFFont): void {
  const spot = spotOn(page, place);
  const size = Math.min(spot.height, spot.width) * 1.15;
  const width = font.widthOfTextAtSize('X', size);
  const start = spot.at((spot.width - width) / 2, spot.height / 2 + size * 0.35);
  page.drawText('X', { ...start, size, font, color: INK, rotate: spot.turn });
}

function drawStrokes(page: PDFPage, place: Place, strokes: SignedAs['strokes'] & object): void {
  const spot = spotOn(page, place);
  for (const stroke of placeStrokes(strokes, spot)) {
    stroke.slice(1).forEach((to, i) => {
      const from = stroke[i] ?? to;
      page.drawLine({ start: spot.at(...from), end: spot.at(...to), thickness: 1.1, color: INK, lineCap: 1 });
    });
  }
}

/** From the PDF standard: what no reader shows. */
const [HIDDEN, NOT_ON_SCREEN] = [1 << 1, 1 << 5];

const NOT_KEPT = 'Something that was typed in this PDF would get lost. Print it to a new PDF, and add that.';

/** For a field that leaves it to the reader how it looks. Nothing that somebody typed may get lost on the way. */
function drawField(field: PDFField, fonts: Fonts): void {
  const value = field instanceof PDFTextField ? field.acroField.getValue() : undefined;
  const isTyped = value !== undefined && value.decodeText().trim() !== '';
  try {
    if (value && isTyped) requireLetters(value.decodeText().replace(/\s+/g, ' '), fonts);
    field.defaultUpdateAppearances(fonts.regular);
  } catch {
    if (isTyped) throw new PdfProblem(NOT_KEPT);
  }
}

/** Makes its fields part of the page, so that nobody can type in them after others have signed. */
function flatten(pdf: PDFDocument, fonts: Fonts): void {
  if (!pdf.catalog.has(PDFName.of('AcroForm'))) return;
  const form = pdf.getForm();
  for (const field of form.getFields()) {
    const { acroField } = field;
    const isHidden = acroField.getWidgets().map((one) => one.hasFlag(HIDDEN) || one.hasFlag(NOT_ON_SCREEN));
    if (isHidden.length > 0 && isHidden.every(Boolean)) {
      form.removeField(field);
      continue;
    }
    for (let i = isHidden.length - 1; i >= 0; i -= 1) if (isHidden[i]) acroField.removeWidget(i);
    if (field.needsAppearancesUpdate()) drawField(field, fonts);
  }
  form.flatten({ updateFieldAppearances: false });
}

const LONGEST_QUOTE = 40;
const inShort = (text: string): string =>
  text.length > LONGEST_QUOTE ? `${text.slice(0, LONGEST_QUOTE).trimEnd()}…` : text;

/** Puts the answers on the owner's own PDF. What comes out is what everyone reads and signs. */
export async function fillPdf(
  bytes: Uint8Array,
  boxes: readonly FilledBox[],
  files: PaperFonts,
): Promise<Uint8Array> {
  const pdf = await open(bytes);
  pdf.registerFontkit(fontkit);
  const fonts = await embedFonts(pdf, files);
  flatten(pdf, fonts);
  requireLetters(
    boxes
      .map(({ text }) => text)
      .join(' ')
      .replaceAll('\n', ' '),
    fonts,
  );
  const pages = pdf.getPages();
  for (const box of boxes) {
    const page = pages[box.page];
    if (!page) continue;
    if (box.isTick) tick(page, box, fonts.bold);
    else if (!write(page, box, box.text, fonts.regular)) {
      throw new PdfProblem(
        `“${inShort(box.text)}” is too long for its box. Write less, or make the box bigger.`,
      );
    }
  }
  return pdf.save();
}

function sign(page: PDFPage, mark: Mark, signed: SignedAs, { regular, headingFont }: Fonts): void {
  const { typedName, signedOn, strokes } = signed;
  if (mark.kind === 'signature' && strokes) {
    drawStrokes(page, mark, strokes);
    return;
  }
  const words = { signature: typedName, initials: initialsOf(typedName), signed_on: signedOn }[mark.kind];
  const font = mark.kind === 'signed_on' ? regular : headingFont(words);
  write(page, mark, words, font, mark.kind === 'signature' ? MOST_SIGNATURE : undefined);
}

/** Puts everyone's signatures where they belong, and `end` on pages of its own behind them. */
export async function signPdf(
  bytes: Uint8Array,
  marks: readonly Mark[],
  { end, signatures }: { end: Paper; signatures: readonly SignedAs[] },
  files: PaperFonts,
): Promise<Uint8Array> {
  const pdf = await open(bytes);
  pdf.registerFontkit(fontkit);
  const fonts = await embedFonts(pdf, files);
  requireLetters(JSON.stringify(signatures.map(({ typedName, signedOn }) => [typedName, signedOn])), fonts);
  const pages = pdf.getPages();
  for (const mark of marks) {
    const signed = signatures.find(({ name, role }) => name === mark.name && role === mark.role);
    const page = pages[mark.page];
    if (signed && page) sign(page, mark, signed, fonts);
  }
  const last = await PDFDocument.load(await paperPdf(end, files, signatures, { isNumbered: false }));
  for (const page of await pdf.copyPages(last, last.getPageIndices())) pdf.addPage(page);
  return pdf.save();
}
