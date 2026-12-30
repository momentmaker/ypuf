import { describe, expect, it } from 'vitest';
import { whereItWent } from '../../src/client/went.ts';
import type { CategoryId } from '../../src/shared/categories.ts';
import type { PropertySummary } from '../../src/shared/records.ts';

const home = (lines: Partial<Record<CategoryId, string>>): PropertySummary =>
  ({
    lines: Object.entries(lines).map(([category, total]) => ({ category, total })),
  }) as unknown as PropertySummary;

describe('where the money went', () => {
  it('adds up all homes, the most first', () => {
    const went = whereItWent([home({ taxes: '900.00', repairs: '50.00' }), home({ repairs: '1000.00' })]);
    expect(went.map(({ category, amount }) => [category, amount])).toEqual([
      ['repairs', '1050.00'],
      ['taxes', '900.00'],
    ]);
  });

  it('keeps a loan payment together, though the form splits it', () => {
    const [loan, ...others] = whereItWent([home({ mortgage_interest: '700.00', principal: '300.00' })]);
    expect(loan).toEqual({ category: 'loans', label: 'Loans', thing: 'bank', amount: '1000.00' });
    expect(others).toEqual([]);
  });

  it('leaves out what came to nothing, and keeps what came back', () => {
    const went = whereItWent([home({ supplies: '0.00', utilities: '-40.00', insurance: '10.00' })]);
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
    const went = whereItWent([home(Object.fromEntries(ids.map((id, i) => [id, `${100 - i}.00`])))]);
    expect(went).toHaveLength(9);
    expect(went.at(-1)).toMatchObject({ category: null, label: 'Everything else', amount: '183.00' });
  });
});
