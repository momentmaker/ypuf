import { describe, expect, it } from 'vitest';
import { settle } from '../../src/client/street/neighborhood.ts';
import type { Asked } from '../../src/shared/home.ts';

const receipt = (waitsUntil: string | null): Asked => ({
  kind: 'receipt',
  id: 'r',
  title: 'Water heater',
  amount: '1890.00',
  due: null,
  spentOn: '2026-12-09',
  waitsUntil,
});
const homes = (count: number, needy: number, waitsUntil: string | null = null) =>
  Array.from({ length: count }, (_, i) => ({ id: `h${i}`, needs: i < needy ? [receipt(waitsUntil)] : [] }));
const NOBODY = new Set<string>();

describe('a street with many houses', () => {
  it('has the ones that need something up front, and the rest on the hill', () => {
    const { front, behind } = settle(homes(20, 3), { room: 2, stay: NOBODY });
    expect([front.length, behind.length]).toEqual([3, 17]);
  });

  it('leaves one on the hill when what it needs can wait', () => {
    const { behind } = settle(homes(20, 3, '2027-01-02'), { room: 2, stay: NOBODY });
    expect(behind).toHaveLength(18);
  });

  it('fills the front with sleeping ones when few need anything', () => {
    const { front } = settle(homes(20, 0), { room: 4, stay: NOBODY });
    expect(front.map(({ id }) => id)).toEqual(['h0', 'h1', 'h2', 'h3']);
  });

  it('is an ordinary street when only one or two would be on the hill', () => {
    expect(settle(homes(4, 1), { room: 2, stay: NOBODY })).toMatchObject({ behind: [] });
  });

  it('keeps a house where it is when its light just went out', () => {
    const { front } = settle(homes(20, 2), { room: 1, stay: new Set(['h9']) });
    expect(front.map(({ id }) => id)).toEqual(['h0', 'h1', 'h9']);
  });
});
