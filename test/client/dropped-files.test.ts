import { describe, expect, it } from 'vitest';
import { filesIn, sortOut } from '../../src/client/dropped-files.ts';

const file = (name: string, type = '') => new File(['x'], name, { type });

const entryOf = (one: File) => ({
  isFile: true,
  isDirectory: false,
  name: one.name,
  file: (done: (found: File) => void) => done(one),
});

/** Browsers hand out what is in a folder in parts, and then an empty one. */
const folder = (name: string, ...parts: object[][]) => ({
  isFile: false,
  isDirectory: true,
  name,
  createReader: () => {
    const left = [...parts, []];
    return { readEntries: (done: (entries: object[]) => void) => done(left.shift() ?? []) };
  },
});

const read = async (...entries: Parameters<typeof filesIn>[0]) =>
  (await filesIn(entries)).map(({ name }) => name);

describe('what somebody drops', () => {
  it('has every file of a folder, and of the folders in it', async () => {
    const inside = folder('Kitchen', [entryOf(file('sink.jpg'))], [entryOf(file('stove.jpg'))]);
    expect(
      await read(entryOf(file('lease.pdf')), folder('House', [entryOf(file('front.jpg')), inside])),
    ).toEqual(['lease.pdf', 'front.jpg', 'sink.jpg', 'stove.jpg']);
  });

  it('leaves out what a computer hides in every folder', async () => {
    expect(await read(folder('House', [entryOf(file('.DS_Store')), entryOf(file('Thumbs.db'))]))).toEqual([]);
  });

  it('keeps photos and PDFs, and names the rest', () => {
    // #given
    const files = [
      file('front.jpg', 'image/jpeg'),
      file('lease.pdf', 'application/pdf'),
      file('from iPhone.HEIC'),
      file('walk.mov', 'video/quicktime'),
    ];

    // #when
    const { wanted, others } = sortOut(files);

    // #then
    expect([wanted, others].map((all) => all.map(({ name }) => name))).toEqual([
      ['front.jpg', 'lease.pdf', 'from iPhone.HEIC'],
      ['walk.mov'],
    ]);
  });

  it('has a bank’s file only where somebody reads it', () => {
    const bank = file('december.csv', 'text/csv');
    expect([sortOut([bank]).wanted, sortOut([bank], { takesStatements: true }).wanted]).toEqual([[], [bank]]);
  });

  it('takes the photos first, and leaves a bank’s file for later', () => {
    // #given
    const files = [file('receipt.jpg', 'image/jpeg'), file('december.csv', 'text/csv')];

    // #when
    const { wanted, others } = sortOut(files, { takesStatements: true });

    // #then
    expect([wanted, others].map((all) => all.map(({ name }) => name))).toEqual([
      ['receipt.jpg'],
      ['december.csv'],
    ]);
  });
});
