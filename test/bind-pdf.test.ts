import { PDFDocument, PDFName } from '@cantoo/pdf-lib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  bindPdf,
  type Contents,
  drawPaper,
  type Exhibit,
  picturesPdf,
  readyToBind,
} from '../src/shared/papers/bind.ts';
import { PdfProblem } from '../src/shared/papers/own-pdf.ts';
import type { Paper } from '../src/shared/papers/paper.ts';
import { paperPdf } from '../src/shared/papers/pdf.ts';
import { drawnIn, FONTS, ownLease, writingsIn } from './own-pdfs.ts';
import { photoOf } from './samples.ts';

const PAPER: Paper = { title: 'Rent', blocks: [{ kind: 'text', text: 'Line by line' }] };
const ours = async () => ({ bytes: await paperPdf(PAPER, FONTS, [], { isNumbered: false }), isOurs: true });
const theirs = async (shape = {}) => ({ bytes: await ownLease(shape), isOurs: false });

async function bind(exhibits: Exhibit[], rows = 1) {
  const drawn: { contents: Contents[]; hasMarks: boolean }[] = [];
  const cover = (contents: Contents[], hasMarks: boolean): Paper => {
    drawn.push({ contents, hasMarks });
    const list = Array.from({ length: rows }, () => [contents[0]?.title ?? '', `${contents[0]?.page}`]);
    return { title: 'Records', blocks: [{ kind: 'table', head: ['Exhibit', 'Page'], rows: list }] };
  };
  const { bytes, pages } = await bindPdf({ title: 'Records', cover, exhibits, hasMarks: false }, FONTS);
  return { bytes, pages, pdf: await PDFDocument.load(bytes), last: drawn.at(-1) };
}
const startsIn = (last?: { contents: Contents[] }) =>
  last?.contents.map(({ letter, page }) => [letter, page]);

describe('one PDF out of many', () => {
  it('has the first page, then every page of every part, in order', async () => {
    const { pdf, pages, last } = await bind([
      { title: 'The lease', files: [await theirs({ pages: 3 }), await theirs()] },
      { title: 'Rent', files: [await ours()] },
    ]);
    expect([pdf.getPageCount(), pages, startsIn(last)]).toEqual([
      7,
      7,
      [
        ['A', 2],
        ['B', 7],
      ],
    ]);
  });

  it('says the right page when the first page is longer than one', async () => {
    const { pdf, last } = await bind([{ title: 'Rent', files: [await ours()] }], 60);
    expect([pdf.getPageCount(), startsIn(last)]).toEqual([4, [['A', 4]]]);
  });

  it('writes two things at the bottom of every page: which part it is, and which page', async () => {
    const lease = await theirs();
    const { bytes } = await bind([{ title: 'The lease', files: [lease] }], 0);
    // The first page has its own title and the two words above its empty table.
    expect((await writingsIn(bytes)) - (await writingsIn(lease.bytes))).toBe(3 + 2 * 3);
  });

  it.each([
    [0, { x: 0, y: -30, width: 612, height: 822 }],
    [90, { x: 0, y: 0, width: 612 + 39, height: 792 }],
    [180, { x: 0, y: 0, width: 612, height: 822 }],
    [270, { x: -39, y: 0, width: 612 + 39, height: 792 }],
  ])(
    'adds room for that on somebody else’s page that is turned by %i, so nothing gets covered',
    async (turn, expected) => {
      const { pdf } = await bind([{ title: 'The lease', files: [await theirs({ turn })] }]);
      const box = pdf.getPage(1).getMediaBox();
      expect(Object.fromEntries(Object.entries(box).map(([key, value]) => [key, Math.round(value)]))).toEqual(
        expected,
      );
    },
  );

  it('covers what was cut off where the number goes', async () => {
    const whites = async (crop: [number, number, number, number]) => {
      const { bytes } = await bind([{ title: 'The lease', files: [await theirs({ crop, pages: 1 })] }]);
      return (await drawnIn(bytes)).match(/^1 1 1 rg$/gm)?.length ?? 0;
    };
    expect(await whites([0, 100, 612, 692])).toBe(1);
  });

  it('leaves its own pages as they are', async () => {
    const { pdf } = await bind([{ title: 'Rent', files: [await ours()] }]);
    expect(pdf.getPage(1).getSize()).toEqual({ width: 612, height: 792 });
  });
});

describe('letters that the fonts lack', () => {
  // A PDF has the second it was made in it, and two of them are compared here.
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));
  afterEach(() => vi.useRealTimers());

  const smiley = (text: string): Paper => ({ title: 'Message', blocks: [{ kind: 'text', text }] });

  it('leave a mark, one for all that stand together', async () => {
    const [drawn, expected] = [
      await drawPaper(smiley('Thanks 👍🏽🎉 Dana'), FONTS),
      await drawPaper(smiley('Thanks [?] Dana'), FONTS),
    ];
    expect([drawn.hasMarks, expected.hasMarks]).toEqual([true, false]);
    expect(await drawnIn(drawn.bytes)).toBe(await drawnIn(expected.bytes));
  });

  it('are named on the first page when they are in the name of a file', async () => {
    const { last } = await bind([{ title: 'Lease 租约', files: [await theirs()] }]);
    expect(last).toMatchObject({ hasMarks: true, contents: [{ title: 'Lease 租约' }] });
  });

  it('don’t make up a whole name', async () => {
    const { last } = await bind([{ title: '租约', files: [await theirs()] }]);
    expect(last).toMatchObject({ hasMarks: false, contents: [{ title: 'Paper' }] });
  });
});

describe('a PDF that goes into another', () => {
  it('keeps what somebody typed in it, and nobody can change it anymore', async () => {
    const ready = await readyToBind(
      await ownLease({ hasField: true, typed: 'Dana Ruiz', password: '' }),
      FONTS,
    );
    const { bytes, pdf } = await bind([{ title: 'x', files: [{ bytes: ready, isOurs: false }] }]);
    expect(pdf.getForm().getFields()).toEqual([]);
    expect(await writingsIn(ready)).toBeGreaterThan(await writingsIn(await ownLease()));
    expect(await drawnIn(bytes)).toContain('Do');
  });
});

describe('a PDF with a page that doesn’t say how big it is', () => {
  it('is refused before it can stop all the others', async () => {
    const pdf = await PDFDocument.load(await ownLease());
    pdf.getPage(0).node.delete(PDFName.of('MediaBox'));
    await expect(readyToBind(await pdf.save(), FONTS)).rejects.toThrow(PdfProblem);
  });
});

describe('pictures as a PDF', () => {
  it('puts each on a page of its own', async () => {
    const pdf = await PDFDocument.load(await picturesPdf([await photoOf(30, 20), await photoOf(20, 30)]));
    expect(pdf.getPageCount()).toBe(2);
  });
});
