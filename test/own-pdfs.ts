import {
  decodePDFRawStream,
  degrees,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFRawStream,
  StandardFonts,
} from '@cantoo/pdf-lib';
import bold from '../public/fonts/HankenGrotesk-Bold.ttf?inline';
import regular from '../public/fonts/HankenGrotesk-Regular.ttf?inline';
import title from '../public/fonts/Marcellus-Regular.ttf?inline';
import type { PaperFonts } from '../src/shared/papers/font-paths.ts';

/** Written into the test as a data address. */
const bytesOf = (address: string): ArrayBuffer =>
  Uint8Array.from(atob(address.split(',')[1] ?? ''), (letter) => letter.charCodeAt(0)).buffer;

export const FONTS: PaperFonts = { regular: bytesOf(regular), bold: bytesOf(bold), title: bytesOf(title) };

interface Shape {
  pages?: number;
  /** How far it is turned to be read. */
  turn?: number;
  /** Has a field that someone can type in. */
  hasField?: boolean;
  /** To open it. An empty one only locks it against changes. */
  password?: string;
  /** What somebody typed in its field before, which only a reader that draws fields shows. */
  typed?: string;
  /** Its field can have bold words and such, which the library doesn't read. */
  isRich?: boolean;
  /** The field is there, but no reader shows it. */
  isHidden?: boolean;
  /** What readers show of a page, which can say more than there is. */
  crop?: [number, number, number, number];
}

/** From the PDF standard. */
const HIDDEN = 2;
const RICH_TEXT = 1 << 25;

/** A lease of somebody's own. */
export async function ownLease(shape: Shape = {}): Promise<Uint8Array<ArrayBuffer>> {
  const { pages = 2, turn = 0, hasField, password, typed, isRich, isHidden, crop } = shape;
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.TimesRoman);
  for (let i = 0; i < pages; i += 1) {
    const page = pdf.addPage([612, 792]);
    page.setRotation(degrees(turn));
    if (crop) page.setCropBox(...crop);
    page.drawText('Tenant: ______________', { x: 60, y: 700, size: 12, font });
  }
  if (hasField) {
    const field = pdf.getForm().createTextField('Tenant Name');
    field.addToPage(pdf.getPage(0), { x: 100, y: 690 });
    // As if somebody typed it in a reader, with letters that this font may not have.
    if (typed) field.acroField.setValue(PDFHexString.fromText(typed));
    if (isRich) field.acroField.setFlagTo(RICH_TEXT, true);
    const [widget] = field.acroField.getWidgets();
    if (isHidden) widget?.setFlagTo(HIDDEN, true);
    else if (typed || isRich) widget?.dict.delete(PDFName.of('AP'));
  }
  if (password !== undefined) pdf.encrypt({ ownerPassword: 'the maker', userPassword: password });
  // Or the library would draw the fields after all.
  return new Uint8Array(await pdf.save({ updateFieldAppearances: false }));
}

/** What the pages draw, in the PDF's own words. */
export async function drawnIn(file: Uint8Array): Promise<string> {
  const pdf = await PDFDocument.load(file);
  return pdf.context
    .enumerateIndirectObjects()
    .flatMap(([, object]) => (object instanceof PDFRawStream ? [decodePDFRawStream(object).decode()] : []))
    .map((bytes) => new TextDecoder('latin1').decode(bytes))
    .join('\n');
}

/** How many times it writes something. */
export const writingsIn = async (file: Uint8Array): Promise<number> =>
  (await drawnIn(file)).match(/ Tj$/gm)?.length ?? 0;

/** How many straight lines the pages have, a drawn signature being many short ones. */
export const linesIn = async (file: Uint8Array) =>
  (await drawnIn(file)).match(/^[\d.-]+ [\d.-]+ l$/gm)?.length ?? 0;

/** Letters are written as numbers of four digits, and zero is the empty box for one that a font lacks. */
export const boxesIn = async (file: Uint8Array) =>
  [...(await drawnIn(file)).matchAll(/<([0-9A-F]+)> Tj/g)]
    .flatMap(([, letters = '']) => letters.match(/.{4}/g) ?? [])
    .filter((letter) => letter === '0000').length;
