import { decodePDFRawStream, PDFDocument, PDFRawStream } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';
import bold from '../public/fonts/HankenGrotesk-Bold.ttf?inline';
import regular from '../public/fonts/HankenGrotesk-Regular.ttf?inline';
import title from '../public/fonts/Marcellus-Regular.ttf?inline';
import type { Paper } from '../src/shared/papers/paper.ts';
import { LettersMissing, type PaperFonts, paperPdf } from '../src/shared/papers/pdf.ts';

/** Written into the test as a data address. */
const bytesOf = (address: string): ArrayBuffer =>
  Uint8Array.from(atob(address.split(',')[1] ?? ''), (letter) => letter.charCodeAt(0)).buffer;

const fonts: PaperFonts = { regular: bytesOf(regular), bold: bytesOf(bold), title: bytesOf(title) };

const paper = (...blocks: Paper['blocks']): Paper => ({ title: 'Lease renewal', blocks });
const pagesOf = async (one: Paper) => (await PDFDocument.load(await paperPdf(one, fonts))).getPageCount();
const LONG = 'Tenant looks after the home and tells Landlord about a leak right away. '.repeat(9);

/** How many straight lines the pages have, a drawn signature being many short ones. */
async function linesIn(file: Uint8Array): Promise<number> {
  const pdf = await PDFDocument.load(file);
  const drawings = pdf.context
    .enumerateIndirectObjects()
    .flatMap(([, object]) => (object instanceof PDFRawStream ? [decodePDFRawStream(object).decode()] : []))
    .map((bytes) => new TextDecoder('latin1').decode(bytes));
  return drawings.join('\n').match(/^[\d.-]+ [\d.-]+ l$/gm)?.length ?? 0;
}

describe('a paper as a PDF', () => {
  it('is on US Letter, with its title', async () => {
    const pdf = await PDFDocument.load(await paperPdf(paper({ kind: 'text', text: 'Hello' }), fonts), {
      updateMetadata: false,
    });
    expect([pdf.getTitle(), pdf.getPage(0).getSize()]).toEqual([
      'Lease renewal',
      { width: 612, height: 792 },
    ]);
  });

  it('goes on to another page when one is full', async () => {
    const some = (count: number) =>
      Array.from({ length: count }, () => ({ kind: 'text' as const, text: LONG }));
    expect([await pagesOf(paper(...some(2))), await pagesOf(paper(...some(8)))]).toEqual([1, 2]);
  });

  it('starts a new page for a notice that comes with it', async () => {
    const notice = { kind: 'page' as const, title: 'Notice about floods' };
    expect(await pagesOf(paper({ kind: 'text', text: 'Hello' }, notice))).toBe(2);
  });

  it('fits what is longer than a page, and a word that is wider than one', async () => {
    const text = `${LONG.repeat(12)} ${'x'.repeat(400)}`;
    expect(await pagesOf(paper({ kind: 'text', text }))).toBeGreaterThan(1);
  });

  it('goes on with a cell that is longer than a page', async () => {
    const table = {
      kind: 'table' as const,
      head: ['Room', 'Moving in', 'Moving out'],
      rows: [['Kitchen', LONG.repeat(4), '']],
    };
    expect(await pagesOf(paper(table))).toBe(3);
  });

  it('draws a signature the way somebody drew it', async () => {
    const lines = paper({ kind: 'signatures', people: [{ name: 'Dana Ruiz', role: 'Tenant' }] });
    const dana = { name: 'Dana Ruiz', role: 'Tenant', typedName: 'Dana Ruiz', signedOn: 'December 25, 2026' };
    const strokes = [[10, 150, 300, 40, 600, 200, 900, 120]];
    const drawn = await linesIn(await paperPdf(lines, fonts, [{ ...dana, strokes }]));
    const typed = await linesIn(await paperPdf(lines, fonts, [{ ...dana, strokes: null }]));
    expect(drawn - typed).toBe(3);
  });

  it('has room for a long name under its line', async () => {
    const people = (name: string) => Array.from({ length: 12 }, () => ({ name, role: 'Landlord' }));
    const pages = (name: string) => pagesOf(paper({ kind: 'signatures', people: people(name) }));
    const long = 'The Rivera and Andrews Family Revocable Living Trust of 2019, by its trustee Ana Rivera';
    expect([await pages('Ana Rivera'), await pages(long)]).toEqual([1, 2]);
  });

  it('draws names from most of Europe', async () => {
    const people = [{ name: 'José Řezníček', role: 'Tenant' }];
    expect(await pagesOf(paper({ kind: 'signatures', people }))).toBe(1);
  });

  it('says which letters it can’t draw instead of leaving them out', async () => {
    const people = [{ name: '王小明', role: 'Tenant' }];
    const attempt = paperPdf(paper({ kind: 'signatures', people }), fonts);
    await expect(attempt).rejects.toEqual(new LettersMissing('王小明'));
  });
});
