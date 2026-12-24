import { describe, expect, it } from 'vitest';
import { type BankLine, type Books, otherSide, type RentingLease, suggest } from '../src/shared/matching.ts';

const dana: RentingLease = {
  id: 'dana',
  tenants: ['Dana Ruiz'],
  rentCents: 185_000,
  balanceCents: 185_000,
  paidAs: [],
};
const lee: RentingLease = {
  id: 'lee',
  tenants: ['Marcus Lee', 'Priya Lee'],
  rentCents: 142_500,
  balanceCents: 142_500,
  paidAs: [],
};
const books = (overrides: Partial<Books> = {}): Books => ({
  leases: [dana, lee],
  bills: [],
  expenses: [],
  past: [],
  ...overrides,
});
const line = (description: string, dollars: number, postedOn = '2026-12-02'): BankLine => ({
  description,
  cents: Math.round(dollars * 100),
  postedOn,
});

describe('the other side of a payment', () => {
  it.each([
    ['ZELLE FROM DANA RUIZ ON 12/01 REF PP0ABC1', 'dana ruiz'],
    ['Venmo payment 1029384 MARCUS LEE', 'marcus lee'],
    ['POS PURCHASE 4417 THE HOME DEPOT #6542 AUSTIN TX', 'home depot austin tx'],
    ['MOBILE DEPOSIT 000123', ''],
  ])('is what is left of %s', (description, name) => {
    expect(otherSide(description)).toBe(name);
  });
});

describe('money that came in', () => {
  it('is rent from the tenant it names, even when the amount is off', () => {
    expect(suggest(line('ZELLE FROM DANA RUIZ', 900), books())).toEqual({
      as: 'rent',
      leaseId: 'dana',
      isSure: true,
    });
  });

  it('is rent from someone who paid it before under another name', () => {
    const known = { ...dana, paidAs: ['Zelle from Ruiz Landscaping 8841'] };
    const suggestion = suggest(
      line('ZELLE FROM RUIZ LANDSCAPING 9020', 1000),
      books({ leases: [known, lee] }),
    );
    expect(suggestion).toMatchObject({ leaseId: 'dana', isSure: true });
  });

  it('is likely from a family member when the last name and the amount agree', () => {
    expect(suggest(line('VENMO ROBERT LEE', 1425), books())).toMatchObject({ leaseId: 'lee', isSure: true });
    expect(suggest(line('VENMO ROBERT LEE', 500), books())).toMatchObject({ leaseId: 'lee', isSure: false });
  });

  it('is only a guess when nothing but the amount points at one lease', () => {
    expect(suggest(line('MOBILE DEPOSIT 000123', 1425), books())).toEqual({
      as: 'rent',
      leaseId: 'lee',
      isSure: false,
    });
  });

  it('is left to the owner when two leases fit equally well', () => {
    const twin = { ...lee, tenants: ['Ana Cole'], rentCents: 185_000, balanceCents: 185_000 };
    expect(suggest(line('MOBILE DEPOSIT 000123', 1850), books({ leases: [dana, twin] }))).toBeNull();
  });

  it('is left to the owner when nothing fits', () => {
    expect(suggest(line('INTEREST EARNED', 0.42), books())).toBeNull();
  });
});

describe('money that went out', () => {
  const water = line('POS PURCHASE LOWES #1123', -1890, '2026-12-10');

  it('is an expense that is already in the books', () => {
    const expenses = [
      { id: 'far', spentOn: '2026-11-20', cents: 189_000 },
      { id: 'near', spentOn: '2026-12-09', cents: 189_000 },
    ];
    expect(suggest(water, books({ expenses }))).toEqual({ as: 'booked', expenseId: 'near', isSure: true });
  });

  it('pays a bill with the same amount', () => {
    const bills = [{ id: 'tax', cents: 621_480, dueOn: '2027-01-31' }];
    expect(suggest(line('TRAVIS CO TAX', -6214.8, '2026-12-20'), books({ bills }))).toMatchObject({
      as: 'bill',
      billId: 'tax',
    });
  });

  it('is filed like the last time the same store was filed, for the owner to confirm', () => {
    const past = [
      {
        description: 'POS PURCHASE LOWES #0042',
        propertyId: 'creek',
        category: 'supplies' as const,
        name: 'Hardware store',
        vendor: "Lowe's",
      },
    ];
    expect(suggest(water, books({ past }))).toEqual({
      as: 'expense',
      propertyId: 'creek',
      category: 'supplies',
      name: 'Hardware store',
      vendor: "Lowe's",
      isSure: false,
    });
  });

  it('is left to the owner the first time', () => {
    expect(suggest(water, books())).toBeNull();
  });
});
