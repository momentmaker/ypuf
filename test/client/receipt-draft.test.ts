import { describe, expect, it } from 'vitest';
import { type Draft, emptyDraft, typeDraftName, typeVendor } from '../../src/client/draft.ts';
import { doubtsAbout, fillIn } from '../../src/client/receipt-draft.ts';
import type { ReceiptRead } from '../../src/shared/receipt-reading.ts';
import type { Expense } from '../../src/shared/records.ts';

const TODAY = '2026-12-23';
const start = emptyDraft(TODAY, '');
const homes = [
  { id: 'maple', street: '1204 Maple Street', city: 'Austin', zip: '78704' },
  { id: 'cedar', street: '88 Cedar Lane', city: 'Round Rock', zip: '78664' },
];

const read = (fields: Partial<ReceiptRead> = {}): ReceiptRead => ({
  problem: null,
  vendor: 'Home Depot',
  spentOn: '2026-12-20',
  amount: '86.42',
  description: 'Paint and rollers',
  category: 'repairs',
  street: null,
  zip: null,
  unsure: [],
  ...fields,
});

const paid = (fields: Partial<Expense>): Expense =>
  ({ vendor: 'Home Depot', name: null, ...fields }) as Expense;

const fill = (given: Partial<ReceiptRead> = {}, past: Expense[] = [], draft: Draft = start) =>
  fillIn(draft, start, read(given), { past, homes });

describe('filling in the form from a receipt', () => {
  it('fills in what the receipt says', () => {
    expect(fill()).toMatchObject({
      vendor: 'Home Depot',
      spentOn: '2026-12-20',
      amount: '86.42',
      description: 'Paint and rollers',
      category: 'repairs',
    });
  });

  it('never writes over what the owner already typed', () => {
    const typed = { ...start, amount: '90.00', vendor: 'Lowe’s' };
    expect(fill({}, [], typed)).toMatchObject({ amount: '90.00', vendor: 'Lowe’s', spentOn: '2026-12-20' });
  });

  it('leaves the form as it was where the receipt says nothing', () => {
    const blank = { vendor: null, spentOn: null, amount: null, description: null, category: null };
    expect(fill(blank)).toEqual(start);
  });

  it('picks the rental whose address is on it', () => {
    expect(fill({ street: '1204 maple st.', zip: '78704' }).propertyId).toBe('maple');
  });

  it('stays with the rental of the receipt before when there is no address', () => {
    const next = emptyDraft(TODAY, 'cedar');
    expect(fillIn(next, next, read(), { past: [], homes }).propertyId).toBe('cedar');
  });

  it('spells the store the way the owner does', () => {
    expect(fill({ vendor: 'HOME DEPOT' }, [paid({ category: 'repairs' })]).vendor).toBe('Home Depot');
  });
});

describe('the tax line from a receipt', () => {
  it('is the one the owner always uses for that store, with their name for it', () => {
    const past = [paid({ category: 'supplies', name: 'Bits' }), paid({ category: 'supplies', name: 'Bobs' })];
    expect(fill({}, past)).toMatchObject({ category: 'supplies', name: 'Bits' });
  });

  it('is what the receipt looks like when the store is for all kinds of things', () => {
    const past = [
      paid({ category: 'supplies', name: 'Bits' }),
      paid({ category: 'improvement', name: 'Kitchen' }),
      paid({ category: 'repairs', name: 'Paint' }),
    ];
    expect(fill({}, past)).toMatchObject({ category: 'repairs', name: 'Paint' });
  });

  it('is left alone once the owner has picked one', () => {
    const picked: Draft = { ...start, category: 'other', isCategoryGuessed: false };
    expect(fill({}, [], picked).category).toBe('other');
  });

  it('can still follow the name that the owner types next', () => {
    expect(typeDraftName(fill(), 'Lawn mowing', [], []).category).toBe('cleaning_maintenance');
  });

  it('stays when the owner’s name for it says nothing about the line', () => {
    expect(typeDraftName(fill(), 'Unit C', [], []).category).toBe('repairs');
  });

  it('stays when the owner corrects the store', () => {
    expect(typeVendor(fill(), 'Home Depot #512', []).category).toBe('repairs');
  });

  it('never takes the habit of a store that the owner already replaced', () => {
    const past = [paid({ category: 'supplies', name: 'Bits' })];
    const typed = { ...start, vendor: 'Joe’s Handyman' };
    expect(fill({}, past, typed)).toMatchObject({ vendor: 'Joe’s Handyman', name: '', category: 'repairs' });
  });
});

describe('what to look at twice', () => {
  const doubts = (given: Partial<ReceiptRead>, change: Partial<Draft> = {}, past: Expense[] = []) =>
    doubtsAbout({ ...fill(given, past), ...change }, start, read(given), homes);

  it('is nothing when the receipt was clear', () => {
    expect(doubts({})).toEqual({});
  });

  it('is what was hard to read', () => {
    expect(doubts({ unsure: ['amount'] })).toEqual({ amount: 'check' });
  });

  it('is what wasn’t there, such as a date that would otherwise pass for today’s', () => {
    expect(doubts({ spentOn: null, vendor: null })).toEqual({ spentOn: 'missing', vendor: 'missing' });
  });

  it('is settled once the owner changes it', () => {
    const given = { unsure: ['amount' as const], spentOn: null };
    expect(doubts(given, { amount: '96.42', spentOn: '2026-12-19' })).toEqual({});
  });

  describe('with a rental left over from the receipt before', () => {
    const next = emptyDraft(TODAY, 'cedar');
    const doubtsWith = (given: Partial<ReceiptRead>, change: Partial<Draft> = {}) => {
      const filled = fillIn(next, next, read(given), { past: [], homes });
      return doubtsAbout({ ...filled, ...change }, next, read(given), homes);
    };

    it('is the rental, when the receipt is for an address that isn’t one of them', () => {
      expect(doubtsWith({ street: '410 Oak Bend Dr' })).toEqual({ propertyId: 'check' });
    });

    it('is settled when the owner picks another', () => {
      expect(doubtsWith({ street: '410 Oak Bend Dr' }, { propertyId: 'maple' })).toEqual({});
    });

    it('is not the rental when the address is right, or when there is none', () => {
      expect([doubtsWith({ street: '88 Cedar Ln' }), doubtsWith({})]).toEqual([{}, {}]);
    });
  });

  it('is a tax line the receipt doesn’t look like', () => {
    const past = [paid({ category: 'supplies' })];
    expect(doubts({ category: 'improvement' }, {}, past)).toEqual({ category: 'check' });
  });

  it('is not a tax line that the owner picked', () => {
    const past = [paid({ category: 'supplies' })];
    expect(doubts({ category: 'improvement' }, { isCategoryGuessed: false }, past)).toEqual({});
  });
});
