import { describe, expect, it } from 'vitest';
import {
  type Draft,
  draftOf,
  emptyDraft,
  findFiled,
  findTwin,
  nextDraft,
  SHARED,
  toFields,
  typeDraftName,
  typeVendor,
} from '../../src/client/draft.ts';
import { readAmount } from '../../src/shared/format.ts';
import type { Expense, ExpenseName } from '../../src/shared/records.ts';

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

  it.each(['', 'forty', '12.345', '1.2.3', '1 2', '12,5', '1,23.00', '4510000000'])(
    'does not guess at “%s”',
    (typed) => {
      expect(readAmount(typed)).toBeNull();
    },
  );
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

const named = (name: string, category: ExpenseName['category']): ExpenseName => ({
  id: name,
  name,
  category,
  count: 1,
  total: '45.10',
  lastUsedOn: TODAY,
  elsewhere: 0,
});

describe('typing the owner’s own word', () => {
  const names = [named('Pool guy', 'cleaning_maintenance'), named('Gate', 'other')];
  const past = [expense({ vendor: 'Blue Water', name: 'Pool guy', category: 'cleaning_maintenance' })];
  const start = emptyDraft(TODAY, 'maple');

  it('comes from the vendor', () => {
    expect(typeVendor(start, 'blue water', past)).toMatchObject({
      name: 'Pool guy',
      category: 'cleaning_maintenance',
    });
  });

  it('brings its tax line along', () => {
    expect(typeDraftName(start, 'pool guy', names, []).category).toBe('cleaning_maintenance');
  });

  it('brings its tax line even after another was chosen', () => {
    const chosen = filled({ category: 'repairs', isCategoryGuessed: false });
    expect(typeDraftName(chosen, 'Gate', names, []).category).toBe('other');
  });

  it('is read when it is new', () => {
    expect(typeDraftName(start, 'Lawn mowing', names, []).category).toBe('cleaning_maintenance');
  });

  it('keeps the vendor’s usual line when the word says nothing', () => {
    const typed = typeVendor(start, 'Blue Water', past);
    expect(typeDraftName(typed, 'Thing', names, past).category).toBe('cleaning_maintenance');
  });

  it('leaves a line the owner chose when the name is new', () => {
    const chosen = filled({ category: 'repairs', isCategoryGuessed: false });
    expect(typeDraftName(chosen, 'Lawn mowing', names, []).category).toBe('repairs');
  });

  it('stays when the vendor is typed after it', () => {
    const typed = typeDraftName(start, 'Gate', names, []);
    expect(typeVendor(typed, 'Blue Water', past)).toMatchObject({ name: 'Gate', category: 'other' });
  });

  it('can come from the vendor again once it is empty', () => {
    const cleared = typeDraftName(typeDraftName(start, 'Gate', names, []), '', names, []);
    expect(typeVendor(cleared, 'Blue Water', past).name).toBe('Pool guy');
  });
});

describe('sending a draft', () => {
  it('sends clean values', () => {
    expect(toFields(filled({ vendor: ' Home Depot ', amount: '$1,045.10', description: '' }))).toEqual({
      propertyId: 'maple',
      spentOn: TODAY,
      vendor: 'Home Depot',
      name: null,
      category: 'supplies',
      description: null,
      amount: '1045.10',
    });
  });

  it('sends a shared cost with no property', () => {
    expect(toFields(filled({ propertyId: SHARED })).propertyId).toBeNull();
  });

  it('says how an improvement is depreciated', () => {
    const fridge = filled({ category: 'improvement', depreciatesAs: 'five_year', inServiceOn: '' });
    expect(toFields(fridge)).toMatchObject({ depreciatesAs: 'five_year', inServiceOn: null });
  });

  it('says how to write an amount it cannot read', () => {
    expect(() => toFields(filled({ amount: 'forty' }))).toThrow('Write the amount like 45.10');
  });

  it('gives back the same expense when nothing changed', () => {
    const { propertyId, spentOn, vendor, name, category, description, amount } = expense();
    expect(toFields(draftOf(expense()))).toEqual({
      propertyId,
      spentOn,
      vendor,
      name,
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

describe('a receipt that is filed already', () => {
  const filed = expense({ fileCount: 1, vendor: 'Home Depot', amount: '45.10', spentOn: '2026-12-20' });

  it.each([
    ['on the same day', { spentOn: '2026-12-20' }],
    ['a few days apart, because the day was hard to read', { spentOn: TODAY }],
    ['with the store written another way', { spentOn: '2026-12-20', vendor: ' home depot ' }],
  ])('is found %s', (_, fields) => {
    expect(findFiled(filled(fields), [filed])).toBe(filed);
  });

  it.each([
    ['another store', { spentOn: '2026-12-20', vendor: 'Lowe’s' }],
    ['another amount', { spentOn: '2026-12-20', amount: '45.11' }],
    ['a month later, such as the lawn', { spentOn: '2027-01-20' }],
    ['no store', { spentOn: '2026-12-20', vendor: '' }],
  ])('is not one with %s', (_, fields) => {
    expect(findFiled(filled(fields), [filed])).toBeUndefined();
  });

  it('is nothing while the amount is too long to be one', () => {
    expect(findFiled(filled({ spentOn: '2026-12-20', amount: '4510000000' }), [filed])).toBeUndefined();
  });

  it('is not an expense that still waits for its receipt', () => {
    expect(findFiled(filled({ spentOn: '2026-12-20' }), [{ ...filed, fileCount: 0 }])).toBeUndefined();
  });
});
