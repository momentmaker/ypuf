import { describe, expect, it } from 'vitest';
import { wentOut, whereItWent } from '../../src/client/went.ts';
import type { CategoryId } from '../../src/shared/categories.ts';
import type { YearSummary } from '../../src/shared/records.ts';

type Lines = Partial<Record<CategoryId, string>>;

const summary = (homes: Record<string, Lines>, fromEscrow: Record<string, string> = {}): YearSummary =>
  ({
    year: 2026,
    properties: Object.entries(homes).map(([id, lines]) => ({
      propertyId: id === 'shared' ? null : id,
      lines: Object.entries(lines).map(([category, total]) => ({ category, total })),
    })),
    paidFromEscrow: Object.entries(fromEscrow).map(([propertyId, amount]) => ({ propertyId, amount })),
  }) as unknown as YearSummary;

describe('where the money went', () => {
  it('adds up all homes, the most first', () => {
    const went = whereItWent(
      summary({ p1: { taxes: '900.00', repairs: '50.00' }, p2: { repairs: '1000.00' } }),
    );
    expect(went.map(({ category, amount }) => [category, amount])).toEqual([
      ['repairs', '1050.00'],
      ['taxes', '900.00'],
    ]);
  });

  it('can be about one home, or about what was spent for all of them', () => {
    const spent = summary({ p1: { taxes: '900.00' }, shared: { supplies: '5.00' } });
    expect([wentOut(spent, 'p1'), wentOut(spent, null), wentOut(spent)]).toEqual([
      '900.00',
      '5.00',
      '905.00',
    ]);
  });

  it('keeps a loan payment together, though the form splits it', () => {
    const [loan, ...others] = whereItWent(
      summary({ p1: { mortgage_interest: '700.00', principal: '300.00' } }),
    );
    expect(loan).toEqual({ category: 'loans', label: 'Loans', thing: 'bank', amount: '1000.00' });
    expect(others).toEqual([]);
  });

  it('counts tax and insurance once when the lender paid them out of the loan payments', () => {
    const lines = { mortgage_interest: '1000.00', principal: '600.00', taxes: '400.00', insurance: '250.00' };
    const spent = summary({ p1: lines }, { p1: '600.00' });
    expect(whereItWent(spent).map(({ category, amount }) => [category, amount])).toEqual([
      ['loans', '1600.00'],
      ['insurance', '50.00'],
    ]);
    expect(wentOut(spent)).toBe('1650.00');
  });

  it('leaves out what came to nothing, and keeps what came back', () => {
    const went = whereItWent(summary({ p1: { supplies: '0.00', utilities: '-40.00', insurance: '10.00' } }));
    expect(went.map(({ category }) => category)).toEqual(['insurance', 'utilities']);
  });

  it('puts the small ones together, so that it still adds up', () => {
    const ids: CategoryId[] = [
      'taxes',
      'insurance',
      'repairs',
      'utilities',
      'supplies',
      'other',
      'advertising',
      'commissions',
      'auto_travel',
      'improvement',
    ];
    const went = whereItWent(summary({ p1: Object.fromEntries(ids.map((id, i) => [id, `${100 - i}.00`])) }));
    expect(went).toHaveLength(9);
    expect(went.at(-1)).toMatchObject({ category: null, label: 'The small rest', amount: '183.00' });
  });
});
