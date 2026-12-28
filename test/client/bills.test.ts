import { describe, expect, it } from 'vitest';
import {
  billWords,
  monthlyTotal,
  splitWords,
  startBill,
  toBillFields,
  typeTitle,
} from '../../src/client/bills.ts';
import { isAddedTaxBill } from '../../src/shared/bills.ts';
import type { Bill } from '../../src/shared/records.ts';

const BILL: Bill = {
  id: 'b1',
  clusterId: 'c1',
  propertyId: 'p1',
  title: 'HOA dues',
  vendor: null,
  category: 'other',
  amount: '285.00',
  estimate: null,
  dueOn: '2027-01-05',
  everyMonths: null,
  paysItself: false,
  loan: null,
  expenseId: null,
  previousId: null,
  createdAt: '',
  updatedAt: '',
};

const MORTGAGE: Bill = {
  ...BILL,
  title: 'Mortgage',
  category: 'mortgage_interest',
  amount: '1900.00',
  everyMonths: 1,
  paysItself: true,
  loan: { rate: '6.625', balance: '241300.00', escrow: '412.00' },
};

describe('what a bill says about itself', () => {
  it.each([
    [BILL, 'by January 5'],
    [{ ...BILL, everyMonths: 3 as const }, 'by January 5, every 3 months'],
    [MORTGAGE, 'pays itself January 5, every month, $241,300 to go'],
  ])('is when it is due and how often', (bill, words) => {
    expect(billWords(bill, '2026-12-24')).toBe(words);
  });

  it('shows how a loan payment splits, whatever amount is typed', () => {
    expect(splitWords(MORTGAGE, '1,900')).toBe('$1,332.18 interest, $155.82 principal, $412.00 escrow');
  });

  it('shows no split for other bills', () => {
    expect(splitWords(BILL, '285')).toBeNull();
  });
});

describe('typing a bill', () => {
  it('knows the tax line and how often the usual ones come', () => {
    expect(typeTitle(startBill('p1'), 'Mortgage')).toMatchObject({
      category: 'mortgage_interest',
      everyMonths: 1,
    });
  });

  it('sends the loan along once the rate and the balance are there', () => {
    const typed = { ...startBill('p1', MORTGAGE), rate: '6.5%', balance: '$200,000', escrow: '' };
    expect(toBillFields(typed).loan).toEqual({ rate: '6.5', balance: '200000', escrow: null });
  });

  it('asks for the other half when only one is there', () => {
    const typed = { ...startBill('p1', MORTGAGE), rate: '' };
    expect(() => toBillFields(typed)).toThrow('both the rate and what you still owe');
  });

  it('forgets the loan when the bill turns out to be something else', () => {
    const typed = { ...startBill('p1', MORTGAGE), category: 'repairs' as const };
    expect(toBillFields(typed).loan).toBeNull();
  });
});

describe('a usual month', () => {
  it('spreads what comes less often', () => {
    const yearly = { ...BILL, amount: '1200.00', everyMonths: 12 as const };
    expect(monthlyTotal([MORTGAGE, yearly, BILL])).toBe('2000.00');
  });

  it('says nothing when no bill repeats', () => {
    expect(monthlyTotal([BILL])).toBeNull();
  });

  it('counts a bill once, even when two of its days are open', () => {
    // #given
    const lawn = { ...BILL, id: 'now', title: 'Lawn care', amount: '60.00', everyMonths: 1 as const };
    const next = { ...lawn, id: 'next', dueOn: '2027-02-05', previousId: 'now' };

    // #when
    const total = monthlyTotal([lawn, next]);

    // #then
    expect(total).toBe('60.00');
  });

  it('counts two bills that look the same, such as the water of two units', () => {
    // #given
    const water = { ...BILL, title: 'Water', amount: '60.00', everyMonths: 1 as const };

    // #when
    const total = monthlyTotal([water, { ...water, id: 'other' }]);

    // #then
    expect(total).toBe('120.00');
  });
});

describe('the bill that goes away when the lender pays', () => {
  const ADDED = { ...BILL, title: 'Property tax', category: 'taxes' as const, amount: null, vendor: null };

  it('is the one that ypuf added', () => {
    expect(isAddedTaxBill(ADDED)).toBe(true);
  });

  it.each<[string, Partial<Bill>]>([
    ['repeats', { everyMonths: 12 }],
    ['says who gets paid', { vendor: 'Travis County' }],
    ['has another name', { title: 'MUD tax' }],
    ['has an amount', { amount: '9683.12' }],
    ['is paid', { expenseId: 'e1' }],
    ['is for something else', { category: 'insurance' }],
  ])('is never one that %s', (_what, changes) => {
    expect(isAddedTaxBill({ ...ADDED, ...changes })).toBe(false);
  });
});
