import { describe, expect, it } from 'vitest';
import {
  type Draft,
  draftOf,
  emptyDraft,
  findTwin,
  nextDraft,
  SHARED,
  toFields,
  typeVendor,
} from '../../src/client/draft.ts';
import { readAmount } from '../../src/client/format.ts';
import type { Expense } from '../../src/shared/records.ts';

const TODAY = '2026-12-23';

const expense = (fields: Partial<Expense> = {}): Expense => ({
  id: 'e1',
  clusterId: 'c1',
  propertyId: 'maple',
  spentOn: '2026-12-02',
  amount: '45.10',
  category: 'supplies',
  nameId: null,
  name: null,
  vendor: 'Home Depot',
  description: null,
  noReceipt: false,
  fileCount: 0,
  paymentId: null,
  paymentTotal: null,
  inServiceOn: null,
  depreciatesAs: null,
  createdAt: '2026-12-02T12:00:00.000Z',
  updatedAt: '2026-12-02T12:00:00.000Z',
  ...fields,
});

const filled = (fields: Partial<Draft> = {}): Draft => ({
  ...emptyDraft(TODAY, 'maple'),
  vendor: 'Home Depot',
  category: 'supplies',
  amount: '45.10',
  ...fields,
});

describe('reading a typed amount', () => {
  it.each([
    ['45.10', '45.10'],
    ['45.1', '45.1'],
    [' $1,284.50 ', '1284.50'],
    ['-35', '-35'],
    ['(35.00)', '-35.00'],
    ['−$35.00', '-35.00'],
    ['.99', '0.99'],
  ])('reads %s', (typed, amount) => {
    expect(readAmount(typed)).toBe(amount);
  });

  it.each(['', 'forty', '12.345', '1.2.3', '1 2', '12,5', '1,23.00'])('does not guess at “%s”', (typed) => {
    expect(readAmount(typed)).toBeNull();
  });
});

describe('typing a vendor', () => {
  const past = [expense({ id: 'new', category: 'repairs' }), expense({ id: 'old' })];

  it('fills in the category used last time', () => {
    const draft = typeVendor(emptyDraft(TODAY, 'maple'), 'home depot ', past);
    expect(draft).toMatchObject({ vendor: 'home depot ', category: 'repairs' });
  });

  it('takes the guess back when the vendor changes', () => {
    const guessed = typeVendor(emptyDraft(TODAY, 'maple'), 'Home Depot', past);
    expect(typeVendor(guessed, 'Home Depot Garden', past).category).toBe('');
  });

  it('leaves a category the owner chose', () => {
    const chosen = filled({ vendor: '', category: 'improvement', isCategoryGuessed: false });
    expect(typeVendor(chosen, 'Home Depot', past).category).toBe('improvement');
  });
});

describe('sending a draft', () => {
  it('sends clean values', () => {
    expect(toFields(filled({ vendor: ' Home Depot ', amount: '$1,045.10', description: '' }))).toEqual({
      propertyId: 'maple',
      spentOn: TODAY,
      vendor: 'Home Depot',
      category: 'supplies',
      description: null,
      amount: '1045.10',
    });
  });

  it('sends a shared cost with no property', () => {
    expect(toFields(filled({ propertyId: SHARED })).propertyId).toBeNull();
  });

  it('says how to write an amount it cannot read', () => {
    expect(() => toFields(filled({ amount: 'forty' }))).toThrow('Write the amount like 45.10');
  });

  it('gives back the same expense when nothing changed', () => {
    const { propertyId, spentOn, vendor, category, description, amount } = expense();
    expect(toFields(draftOf(expense()))).toEqual({
      propertyId,
      spentOn,
      vendor,
      category,
      description,
      amount,
    });
  });
});

describe('the next row', () => {
  it('keeps the date and the property', () => {
    const next = nextDraft(filled({ spentOn: '2026-11-04' }));
    expect(next).toEqual(emptyDraft('2026-11-04', 'maple'));
  });
});

describe('noticing an expense that is already there', () => {
  it('finds one with the same amount and no receipt', () => {
    const past = [expense({ id: 'filed', fileCount: 1 }), expense({ id: 'twin', amount: '45.10' })];
    expect(findTwin(filled({ amount: '$45.1' }), past)?.id).toBe('twin');
  });

  it('finds nothing until there is an amount', () => {
    expect(findTwin(filled({ amount: '' }), [expense()])).toBeUndefined();
  });
});
