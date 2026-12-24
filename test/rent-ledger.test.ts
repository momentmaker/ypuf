import { describe, expect, it } from 'vitest';
import { nextRentDay, type RentTerms, rentDays, standingOf } from '../src/shared/rent.ts';

const TODAY = '2026-12-23';

const terms = (overrides: Partial<RentTerms> = {}): RentTerms => ({
  rentCents: 185_000,
  dueDay: 1,
  countFrom: '2026-10-01',
  graceDays: 3,
  lastDay: null,
  ...overrides,
});

const paid = (on: string, cents = 185_000) => ({ kind: 'payment' as const, on, cents });

describe('the days rent comes due', () => {
  it('are once a month, across the new year', () => {
    expect(rentDays(terms({ countFrom: '2026-11-15', dueDay: 5 }), '2027-02-05')).toEqual([
      '2026-12-05',
      '2027-01-05',
      '2027-02-05',
    ]);
  });

  it('include the first day that counts', () => {
    expect(rentDays(terms({ countFrom: '2026-12-01' }), TODAY)).toEqual(['2026-12-01']);
  });

  it('stop when the tenant leaves', () => {
    expect(rentDays(terms({ lastDay: '2026-11-20' }), TODAY)).toEqual(['2026-10-01', '2026-11-01']);
  });

  it('are none before the lease starts', () => {
    expect(rentDays(terms({ countFrom: '2027-01-01' }), TODAY)).toEqual([]);
  });

  it('say when the next one is, and that there is none after a move-out', () => {
    expect(nextRentDay(terms(), TODAY)).toBe('2027-01-01');
    expect(nextRentDay(terms({ lastDay: '2026-12-31' }), TODAY)).toBeNull();
  });
});

describe('where a tenant stands', () => {
  it('is even when every month is paid', () => {
    const entries = [paid('2026-10-01'), paid('2026-11-02'), paid('2026-12-01')];
    expect(standingOf(terms(), entries, TODAY)).toMatchObject({
      balanceCents: 0,
      openSince: null,
      isLate: false,
    });
  });

  it('is late once the grace days are over, not before', () => {
    const entries = [paid('2026-10-01'), paid('2026-11-02')];
    expect(standingOf(terms(), entries, '2026-12-04')).toMatchObject({
      balanceCents: 185_000,
      isLate: false,
    });
    expect(standingOf(terms(), entries, '2026-12-05')).toMatchObject({
      openSince: '2026-12-01',
      isLate: true,
    });
  });

  it('puts money on the oldest month first', () => {
    // #given
    const entries = [paid('2026-10-01', 100_000), paid('2026-12-01', 185_000)];
    // #when
    const { owed } = standingOf(terms(), entries, TODAY);
    // #then
    expect(owed.map(({ paidCents }) => paidCents)).toEqual([185_000, 100_000, 0]);
  });

  it('counts fees and charges like rent, in the order they came', () => {
    const entries = [
      { kind: 'late_fee' as const, on: '2026-10-05', cents: 10_000 },
      paid('2026-10-20', 195_000),
      paid('2026-11-01'),
      paid('2026-12-01'),
    ];
    expect(standingOf(terms(), entries, TODAY).balanceCents).toBe(0);
  });

  it('takes a credit off what is owed', () => {
    const entries = [
      paid('2026-10-01'),
      paid('2026-11-01'),
      paid('2026-12-01', 165_000),
      { kind: 'credit' as const, on: '2026-12-01', cents: 20_000 },
    ];
    expect(standingOf(terms(), entries, TODAY).balanceCents).toBe(0);
  });

  it('is ahead when next month is already paid', () => {
    const entries = [paid('2026-10-01'), paid('2026-11-01'), paid('2026-12-01'), paid('2026-12-20')];
    expect(standingOf(terms(), entries, TODAY)).toMatchObject({ balanceCents: -185_000, isLate: false });
  });

  it('leaves out a charge that is not due yet', () => {
    const entries = [
      paid('2026-10-01'),
      paid('2026-11-01'),
      paid('2026-12-01'),
      { kind: 'charge' as const, on: '2027-01-10', cents: 5_000 },
    ];
    expect(standingOf(terms(), entries, TODAY).balanceCents).toBe(0);
  });
});
