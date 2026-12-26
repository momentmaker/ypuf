import { PDFDocument } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';
import type { Paper, Side } from '../src/shared/papers/paper.ts';
import { LettersMissing, PhotoMissing, paperPdf } from '../src/shared/papers/pdf.ts';
import { boxesIn, drawnIn, FONTS as fonts, linesIn, writingsIn } from './own-pdfs.ts';
import { JPEG, photoOf } from './samples.ts';

const paper = (...blocks: Paper['blocks']): Paper => ({ title: 'Lease renewal', blocks });
const pagesOf = async (one: Paper) => (await PDFDocument.load(await paperPdf(one, fonts))).getPageCount();
const LONG = 'Tenant looks after the home and tells Landlord about a leak right away. '.repeat(9);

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

  it('says again on each page what the columns of a long table are', async () => {
    // #given
    const table = (count: number) => ({
      kind: 'table' as const,
      head: ['Date', 'Due'],
      rows: Array.from({ length: count }, () => ['', '']),
    });
    const words = async (count: number) =>
      writingsIn(await paperPdf(paper(table(count)), fonts, [], { isNumbered: false }));
    // #when
    const [onePage, threePages] = [await words(5), await words(60)];
    // #then
    expect(threePages - onePage).toBe(2 * 2);
  });

  it('draws a signature the way somebody drew it', async () => {
    const lines = paper({ kind: 'signatures', people: [{ name: 'Dana Ruiz', role: 'Tenant' }] });
    const dana = { name: 'Dana Ruiz', role: 'Tenant', typedName: 'Dana Ruiz', signedOn: 'December 25, 2026' };
    const strokes = [[10, 150, 300, 40, 600, 200, 900, 120]];
    const drawn = await linesIn(await paperPdf(lines, fonts, [{ ...dana, strokes }]));
    const typed = await linesIn(await paperPdf(lines, fonts, [{ ...dana, strokes: null }]));
    expect(drawn - typed).toBe(3);
  });

  it('puts what is on two sides at the same height, also when one side has less', async () => {
    // #given
    const photo = await photoOf(40, 30);
    const side = (title: string, ids: string[]) => ({
      title,
      text: '',
      photos: ids.map((id) => ({ id, words: '' })),
    });
    const both = {
      kind: 'sides' as const,
      about: 'Kitchen',
      sides: [side('In', ['a']), side('Out', ['b', 'c'])] as [Side, Side],
    };
    // #when
    const file = await paperPdf({ title: 'Rooms', blocks: [both] }, fonts, [], {
      photos: new Map(['a', 'b', 'c'].map((id) => [id, photo])),
    });
    // #then
    const moves = [
      ...(await drawnIn(file)).matchAll(/1 0 0 1 ([\d.]+) ([\d.]+) cm\n1 0 0 1 0 0 cm\n[\d.]+ 0 0 [\d.]+/g),
    ];
    const [a, b, c] = moves.map(([, x, y]) => ({ x: Number(x), y: Number(y) }));
    expect([a?.y === b?.y, c?.x === b?.x, (a?.x ?? 0) < (b?.x ?? 0)]).toEqual([true, true, true]);
  });

  it('says again on the next page which photos are from before', async () => {
    // #given
    const photo = await photoOf(30, 40);
    const wall = async (count: number) => {
      const ids = Array.from({ length: count }, (_, i) => String(i));
      const side = (title: string): Side => ({
        title,
        text: '',
        photos: ids.map((id) => ({ id, words: '' })),
      });
      const both = {
        kind: 'sides' as const,
        about: 'Kitchen',
        sides: [side('In'), side('Out')] as [Side, Side],
      };
      const photos = new Map(ids.map((id) => [id, photo]));
      return paperPdf({ title: 'Rooms', blocks: [both] }, fonts, [], { photos, isNumbered: false });
    };
    // #when
    const words = async (count: number) => {
      const file = await wall(count);
      const captions = 2 * count;
      return {
        pages: (await PDFDocument.load(file)).getPageCount(),
        said: (await writingsIn(file)) - captions,
      };
    };
    // #then
    expect([await words(1), await words(3)]).toEqual([
      { pages: 1, said: 1 + 2 },
      { pages: 2, said: 1 + 2 + 2 },
    ]);
  });

  it('puts two photos beside each other, and says so when one is gone', async () => {
    // #given
    const photo = (id: string) => ({ id, words: 'Taken January 3, 2027' });
    const wall = (count: number) =>
      paper({
        kind: 'photos',
        room: 'Kitchen',
        photos: Array.from({ length: count }, (_, i) => photo(String(i))),
      });
    const picture = await photoOf(80, 60);
    const drawnWith = async (count: number, photos: Map<string, Uint8Array>) =>
      PDFDocument.load(await paperPdf(wall(count), fonts, [], { photos }));
    const all = new Map(Array.from({ length: 8 }, (_, i) => [String(i), picture]));
    // #when
    const [six, seven, gone] = await Promise.all([
      drawnWith(6, all),
      drawnWith(7, all),
      drawnWith(6, new Map()),
    ]);
    // #then
    expect([six, seven, gone].map((pdf) => pdf.getPageCount())).toEqual([1, 2, 1]);
  });

  it('isn’t drawn for sending with a photo that can’t be opened, and names the room', async () => {
    // #given
    const wall = paper({ kind: 'photos', room: 'Kitchen', photos: [{ id: 'sink', words: '' }] });
    const cutOff = new Map([['sink', JPEG]]);
    // #when
    const attempt = paperPdf(wall, fonts, [], { photos: cutOff, needsPhotos: true });
    // #then
    await expect(attempt).rejects.toEqual(new PhotoMissing('Kitchen'));
  });

  it('isn’t drawn for sending when a photo of one of two days can’t be opened, either', async () => {
    const side = (title: string, ...ids: string[]) => ({
      title,
      text: '',
      photos: ids.map((id) => ({ id, words: '' })),
    });
    const both = paper({ kind: 'sides', about: 'Kitchen', sides: [side('In'), side('Out', 'sink')] });
    const attempt = paperPdf(both, fonts, [], { photos: new Map(), needsPhotos: true });
    await expect(attempt).rejects.toEqual(new PhotoMissing('Kitchen'));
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

  it('draws a Vietnamese name in a heading and as a typed signature', async () => {
    const name = 'Nguyễn Thị Hạnh';
    const signed = { name, role: 'Tenant', typedName: name, signedOn: 'December 25, 2026', strokes: null };
    const lines = { kind: 'signatures' as const, people: [{ name, role: 'Tenant' }] };
    const file = await paperPdf(paper({ kind: 'heading', text: name }, lines), fonts, [signed]);
    expect(await boxesIn(file)).toBe(0);
  });

  it('says which letters it can’t draw instead of leaving them out', async () => {
    const people = [{ name: '王小明', role: 'Tenant' }];
    const attempt = paperPdf(paper({ kind: 'signatures', people }), fonts);
    await expect(attempt).rejects.toEqual(new LettersMissing('王小明'));
  });
});
