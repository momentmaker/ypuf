import { describe, expect, it } from 'vitest';
import { emptyDraft, SHARED } from '../../src/client/draft.ts';
import {
  emptyPart,
  leftToSplit,
  mortgageParts,
  partsLikeLast,
  splitProgress,
  startSplit,
  type TypedPart,
  toParts,
} from '../../src/client/split.ts';
import type { Expense } from '../../src/shared/records.ts';

const part = (fields: Partial<TypedPart> = {}): TypedPart => ({ ...emptyPart('maple'), ...fields });

const paid = (fields: Partial<Expense>): Expense => ({
  id: 'e1',
  clusterId: 'c1',
  propertyId: 'maple',
  spentOn: '2026-11-01',
  amount: '380.00',
  category: 'taxes',
  nameId: null,
  name: null,
  vendor: 'First Bank',
  description: null,
  noReceipt: false,
  fileCount: 0,
  paymentId: 'november',
  paymentTotal: '1842.10',
  inServiceOn: null,
  depreciatesAs: null,
  createdAt: '2026-11-01T12:00:00.000Z',
  updatedAt: '2026-11-01T12:00:00.000Z',
  ...fields,
});

describe('what is left to split', () => {
  it('counts down as parts are typed', () => {
    const parts = [part({ amount: '912.40' }), part({ amount: '$429.70' }), part()];
    expect(leftToSplit('$1,842.10', parts)).toBe('500.00');
  });

  it('goes below zero when the parts are too much', () => {
    expect(leftToSplit('10', [part({ amount: '10.05' })])).toBe('-0.05');
  });

  it.each([
    ['', '5'],
    ['10', 'five'],
  ])('is unknown for a payment of “%s” with a part of “%s”', (total, amount) => {
    expect(leftToSplit(total, [part({ amount })])).toBeNull();
  });
});

describe('saying how the split is going', () => {
  it.each([
    ['10', ['4', '6'], 'It all adds up.'],
    ['10', ['4', ''], '$6.00 left to split'],
    ['10', ['4', '7'], '$1.00 too much'],
    ['-10', ['-4', ''], '$6.00 left to split'],
    ['-10', ['-4', '-7'], '$1.00 too much'],
  ])('for a payment of %s in parts of %j', (total, amounts, words) => {
    const parts = amounts.map((amount) => part({ amount }));
    expect(splitProgress(total, parts)?.words).toBe(words);
  });
});

describe('starting to split', () => {
  it('keeps what was typed as the first part', () => {
    // #given
    const draft = { ...emptyDraft('2026-12-01', 'maple'), name: 'Faucet', category: 'repairs' as const };

    // #when
    const [first, second] = startSplit(draft);

    // #then
    expect([first?.name, first?.category, second?.name, second?.propertyId]).toEqual([
      'Faucet',
      'repairs',
      '',
      'maple',
    ]);
  });

  it('knows what is inside a mortgage payment', () => {
    expect(mortgageParts('maple').map(({ category }) => category)).toEqual([
      'mortgage_interest',
      'principal',
      'taxes',
      'insurance',
    ]);
  });

  it('starts from last month, without the amounts that change every month', () => {
    // #given
    const past = [
      paid({ id: 'other', vendor: 'Home Depot', paymentId: null }),
      paid({ id: 'interest', category: 'mortgage_interest', amount: '912.40', name: 'House loan' }),
      paid({ id: 'tax' }),
      paid({ id: 'older', paymentId: 'october', amount: '379.00' }),
    ];

    // #when
    const parts = partsLikeLast(' first bank', past);

    // #then
    expect(parts?.map(({ name, category, amount }) => [name, category, amount])).toEqual([
      ['House loan', 'mortgage_interest', ''],
      ['', 'taxes', '380.00'],
    ]);
  });

  it('has nothing to start from when that place was never split', () => {
    expect(partsLikeLast('Home Depot', [paid({ vendor: 'Home Depot', paymentId: null })])).toBeNull();
  });
});

describe('sending the parts', () => {
  it('sends clean values', () => {
    const typed = part({ name: ' Faucet ', category: 'repairs', amount: '$1,045.10', propertyId: SHARED });
    expect(toParts([typed])).toEqual([
      { name: 'Faucet', category: 'repairs', propertyId: null, amount: '1045.10', description: null },
    ]);
  });

  it('says how to write an amount it cannot read', () => {
    expect(() => toParts([part({ category: 'repairs', amount: '' })])).toThrow('Write the amount like 45.10');
  });
});
