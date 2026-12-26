import { describe, expect, it } from 'vitest';
import { type FiledBefore, fitsHabit, usualWait } from '../../src/shared/habits.ts';
import type { ReceiptRead } from '../../src/shared/receipt-reading.ts';

const read = (more: Partial<ReceiptRead> = {}): ReceiptRead => ({
  problem: null,
  vendor: 'Green Thumb',
  spentOn: '2026-12-20',
  amount: '90.00',
  description: 'Mowing',
  category: 'cleaning_maintenance',
  street: null,
  zip: null,
  unsure: [],
  ...more,
});
const OAK = { id: 'oak', street: '9 Oak St', city: 'Austin', zip: '78704' };
const ELM = { id: 'elm', street: '12 Elm St', city: 'Austin', zip: '78704' };
const before: FiledBefore = {
  store: 'Green Thumb',
  category: 'cleaning_maintenance',
  propertyId: 'oak',
  largest: '95.00',
  homes: [OAK, ELM],
};

describe('a receipt that files itself', () => {
  it('is one like the ones before it', () => {
    expect(fitsHabit(read(), before)).toBe(true);
  });

  it('can say nothing about what kind of cost it is, or where', () => {
    expect(fitsHabit(read({ category: null, street: null }), before)).toBe(true);
  });

  it('can be for the same home, however that is written', () => {
    expect(fitsHabit(read({ street: '9 Oak Street', zip: '78704' }), before)).toBe(true);
  });

  it.each<[string, Partial<ReceiptRead>]>([
    ['is from another store', { vendor: 'Green Thumb Nursery' }],
    ['can’t be read', { problem: 'unreadable' }],
    ['has no store', { vendor: null }],
    ['has no day', { spentOn: null }],
    ['has no amount', { amount: null }],
    ['is a guess', { unsure: ['amount'] }],
    ['looks like another kind of cost', { category: 'repairs' }],
    ['costs more than twice the most so far', { amount: '190.01' }],
    ['is money back', { amount: '-20.00' }],
    ['is for another home', { street: '12 Elm St', zip: '78704' }],
    ['is for a home that ypuf doesn’t know', { street: '400 Pecan Ln', zip: '78745' }],
  ])('waits for the owner when it %s', (_, more) => {
    expect(fitsHabit(read(more), before)).toBe(false);
  });
});

describe('how long the owner waits before writing to a late tenant', () => {
  it('is the middle one, so one slow month doesn’t count', () => {
    expect(
      usualWait([
        { sentOn: '2026-12-06', dueDay: 1 },
        { sentOn: '2026-11-04', dueDay: 1 },
        { sentOn: '2026-10-20', dueDay: 1 },
      ]),
    ).toBe(5);
  });

  it('counts from last month when this month’s rent isn’t due yet', () => {
    const early = { sentOn: '2026-12-03', dueDay: 28 };
    expect(usualWait([early, early, early])).toBe(5);
  });

  it('is at least a day, because rent isn’t late on the day it’s due', () => {
    const same = { sentOn: '2026-12-01', dueDay: 1 };
    expect(usualWait([same, same, same])).toBe(1);
  });
});
