import { PDFDocument } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';
import type { FilledBox, Mark } from '../src/shared/own-papers.ts';
import { checkPdf, fillPdf, PdfProblem, readablePdf, signPdf } from '../src/shared/papers/own-pdf.ts';
import { LettersMissing } from '../src/shared/papers/pdf.ts';
import { drawnIn, FONTS, linesIn, ownLease, writingsIn } from './own-pdfs.ts';

const AT = { page: 0, x: 1000, y: 1000, w: 3000, h: 250 };
const words = (text: string, place = {}): FilledBox => ({ ...AT, text, isTick: false, ...place });
const dana = { name: 'Dana Ruiz', role: 'Tenant' as const };
const signedBy = (strokes: number[][] | null) => ({
  ...dana,
  typedName: 'Dana Ruiz',
  signedOn: 'December 25, 2026',
  strokes,
});
const WAVE = [[10, 150, 300, 40, 600, 200, 900, 120]];
const mark = (kind: Mark['kind']): Mark => ({ ...AT, kind, ...dana });
const END = { title: 'Lease', blocks: [{ kind: 'text' as const, text: 'How this was signed.' }] };

/** Where the first words that were added start, in the page's own points, and which way they run. */
async function startOf(file: Uint8Array): Promise<number[]> {
  const drawn = await drawnIn(file);
  const [, matrix = ''] = [...drawn.matchAll(/([-\d. e]+) Tm\s+<[0-9A-F]+> Tj/g)].at(-1) ?? [];
  return matrix
    .trim()
    .split(/\s+/)
    .map((part) => Math.round(Number(part)) + 0);
}

describe('a PDF of the owner’s own', () => {
  it('opens when its maker only locked it against changes, and says so', async () => {
    expect([await checkPdf(await ownLease()), await checkPdf(await ownLease({ password: '' }))]).toEqual([
      { pages: 2, isLocked: false },
      { pages: 2, isLocked: true },
    ]);
  });

  it.each([
    ['needs a password to open', () => ownLease({ password: 'secret' })],
    ['has too many pages', () => ownLease({ pages: 81 })],
    ['isn’t one at all', async () => new TextEncoder().encode('%PDF-1.7 and nothing else')],
  ])('is refused when it %s', async (_, make) => {
    await expect(checkPdf(await make())).rejects.toThrow(PdfProblem);
  });
});

describe('getting one ready to be read', () => {
  it('leaves it as it is when nothing is in the way', async () => {
    const lease = await ownLease();
    expect(await readablePdf(lease, 30)).toEqual({ bytes: lease, pages: 2, leftOut: 0 });
  });

  it('takes the lock off, because Claude can’t open it otherwise', async () => {
    const { bytes, leftOut } = await readablePdf(await ownLease({ password: '' }), 30);
    expect([await checkPdf(bytes), leftOut]).toEqual([{ pages: 2, isLocked: false }, 0]);
  });

  it('only takes the first pages of a long one', async () => {
    const { bytes, pages, leftOut } = await readablePdf(await ownLease({ pages: 42 }), 30);
    expect([(await checkPdf(bytes)).pages, pages, leftOut]).toEqual([30, 42, 12]);
  });
});

describe('filling one in', () => {
  it.each([
    [0, [1, 0, 0, 1, 63, 695]],
    [90, [0, 1, -1, 0, 75, 81]],
    [180, [-1, 0, 0, -1, 549, 97]],
    [270, [0, -1, 1, 0, 538, 711]],
  ])('puts the words where they show on a page that is turned by %i', async (turn, expected) => {
    const file = await fillPdf(await ownLease({ turn }), [words('Dana Ruiz')], FONTS);
    expect(await startOf(file)).toEqual(expected);
  });

  it('goes by what readers show when a page says that it is bigger than it is', async () => {
    const file = await fillPdf(await ownLease({ crop: [-20, -20, 652, 832] }), [words('Dana Ruiz')], FONTS);
    expect(await startOf(file)).toEqual([1, 0, 0, 1, 63, 695]);
  });

  it.each([
    [
      'a sentence in a small box',
      words('The tenant waters the roses every other day of the week.'.repeat(9)),
    ],
    ['a letter that is wider than its box', words('W', { w: 60 })],
  ])('refuses %s instead of leaving some of it out', async (_, box) => {
    await expect(fillPdf(await ownLease(), [box], FONTS)).rejects.toThrow(PdfProblem);
  });

  it('keeps what somebody typed in a field before, also when the PDF doesn’t say how to draw it', async () => {
    const count = async (shape: object) => writingsIn(await fillPdf(await ownLease(shape), [], FONTS));
    const [typed, empty] = [
      await count({ hasField: true, typed: 'Dana Ruiz' }),
      await count({ hasField: true }),
    ];
    expect(typed - empty).toBe(1);
  });

  it('takes a field for bold words that nobody typed in', async () => {
    const file = await fillPdf(await ownLease({ hasField: true, isRich: true }), [], FONTS);
    expect((await PDFDocument.load(file)).getPageCount()).toBe(2);
  });

  it('refuses a PDF when somebody typed letters in it that ypuf can’t draw', async () => {
    const attempt = fillPdf(await ownLease({ hasField: true, typed: '王伟' }), [], FONTS);
    await expect(attempt).rejects.toThrow(PdfProblem);
  });

  it('keeps what somebody typed in a field that can have bold words', async () => {
    const count = async (shape: object) => writingsIn(await fillPdf(await ownLease(shape), [], FONTS));
    const typed = await count({ hasField: true, typed: 'Dana', isRich: true });
    expect(typed - (await count({ hasField: true }))).toBe(1);
  });

  it('doesn’t bring out a field that is hidden', async () => {
    const stamps = async (shape: object) => {
      const file = await fillPdf(await ownLease({ hasField: true, typed: 'Draft', ...shape }), [], FONTS);
      return (await drawnIn(file)).match(/ Do$/gm)?.length ?? 0;
    };
    expect([await stamps({}), await stamps({ isHidden: true })]).toEqual([1, 0]);
  });

  it('leaves no fields that somebody could type in later', async () => {
    const file = await fillPdf(await ownLease({ hasField: true }), [], FONTS);
    expect((await PDFDocument.load(file)).getForm().getFields()).toEqual([]);
  });

  it('opens again after a locked one was filled in', async () => {
    const file = await fillPdf(await ownLease({ password: '' }), [words('Dana Ruiz')], FONTS);
    expect(await checkPdf(file)).toEqual({ pages: 2, isLocked: false });
  });

  it('says which letters it can’t show', async () => {
    await expect(fillPdf(await ownLease(), [words('王小明')], FONTS)).rejects.toThrow(LettersMissing);
  });

  it('leaves out a box on a page that isn’t there', async () => {
    const file = await fillPdf(await ownLease({ pages: 1 }), [words('Dana', { page: 4 })], FONTS);
    expect((await PDFDocument.load(file)).getPageCount()).toBe(1);
  });
});

describe('signing one', () => {
  it('never fails because of a narrow box, when everyone has signed already', async () => {
    const narrow = { ...mark('signature'), w: 60 };
    const signatures = [signedBy(null)];
    const file = await signPdf(await ownLease(), [narrow], { end: END, signatures }, FONTS);
    expect((await PDFDocument.load(file)).getPageCount()).toBe(3);
  });

  const signed = async (kind: Mark['kind'], strokes: number[][] | null) =>
    signPdf(await ownLease(), [mark(kind)], { end: END, signatures: [signedBy(strokes)] }, FONTS);

  it('draws a signature the way somebody drew it', async () => {
    expect(
      (await linesIn(await signed('signature', WAVE))) - (await linesIn(await signed('signature', null))),
    ).toBe(3);
  });

  it('adds how it was signed on a page behind it', async () => {
    expect((await PDFDocument.load(await signed('initials', null))).getPageCount()).toBe(3);
  });
});
