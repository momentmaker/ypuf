import { describe, expect, it } from 'vitest';
import { copyOf, movedBy, nameOfBox, newBox, sizedBy } from '../../src/client/own-boxes.ts';
import type { Box } from '../../src/shared/own-papers.ts';

const LETTER = { width: 612, height: 792 };
const BOX: Box = { id: 'a', page: 0, x: 9000, y: 100, w: 500, h: 200, goes: { kind: 'tick', label: 'Pets' } };

describe('a box on a PDF', () => {
  it('stands on the line that somebody tapped', () => {
    const { x, y, h } = newBox('text', 2, { x: 1000, y: 5000 }, LETTER);
    expect([x, y + h]).toEqual([1000, 5000]);
  });

  it('stays on the page when it’s dragged over the edge', () => {
    expect([movedBy(BOX, { x: 4000, y: -900 }), sizedBy(BOX, { x: 4000, y: -900 })]).toEqual([
      { ...BOX, x: 9500, y: 0 },
      { ...BOX, w: 1000, h: 60 },
    ]);
  });

  it('has a copy below it, with an id of its own', () => {
    const copy = copyOf(BOX);
    expect([copy.y > BOX.y + BOX.h, copy.id === BOX.id]).toEqual([true, false]);
  });

  it('says what goes in it', () => {
    const goes = [
      { kind: 'text', fact: 'rent', label: '' },
      { kind: 'text', fact: null, label: 'Pool code' },
      { kind: 'signature', who: 'landlord1' },
    ] as const;
    expect(goes.map((one) => nameOfBox({ ...BOX, goes: one }))).toEqual([
      'Rent a month',
      'Pool code',
      'Signature, Landlord',
    ]);
  });
});
