import { describe, expect, it } from 'vitest';
import { keptBar, longestBar } from '../../src/client/kept.ts';

const money = (rent: string, costs: string, loan: string, improvements: string, left: string) => ({
  rent,
  costs,
  loan,
  improvements,
  left,
});

describe('where the rent of one home went', () => {
  it('is in parts, and the last one is what is left', () => {
    const { parts, total } = keptBar(money('67590.00', '29387.00', '29031.00', '0.00', '9172.00'));
    expect(parts).toEqual([
      { kind: 'costs', amount: '29387.00' },
      { kind: 'loan', amount: '29031.00' },
      { kind: 'kept', amount: '9172.00' },
    ]);
    expect(total).toBe(6_759_000);
  });

  it('is longer than the rent when it cost more, and says where the rent ended', () => {
    const bar = keptBar(money('28200.00', '13479.00', '12895.00', '7850.00', '-6024.00'));
    expect(bar.parts.map(({ kind }) => kind)).toEqual(['costs', 'loan', 'last']);
    expect(bar.rentEndsAt).toBeCloseTo(0.824, 3);
  });

  it('says nothing about the rent when the bar ends with it', () => {
    expect(keptBar(money('100.00', '40.00', '0.00', '0.00', '60.00')).rentEndsAt).toBeNull();
  });

  it('has no room for money that came back', () => {
    const { parts } = keptBar(money('1000.00', '-200.00', '0.00', '0.00', '1200.00'));
    expect(parts).toEqual([{ kind: 'kept', amount: '1200.00' }]);
  });

  it('is measured against the longest one', () => {
    const homes = [
      money('100.00', '40.00', '0.00', '0.00', '60.00'),
      money('0.00', '250.00', '0.00', '0.00', '-250.00'),
    ];
    expect(longestBar(homes)).toBe(25_000);
  });
});
