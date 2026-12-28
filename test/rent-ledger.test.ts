import { describe, expect, it } from 'vitest';
import {
  firstPart,
  lastPart,
  nextRentDay,
  type RentTerms,
  rentLines,
  shareOf,
  standingOf,
} from '../src/shared/rent.ts';

const TODAY = '2026-12-23';

const terms = (overrides: Partial<RentTerms> = {}): RentTerms => ({
  rentCents: 185_000,
  dueDay: 1,
  countFrom: '2026-10-01',
  graceDays: 3,
  lastDay: null,
  parts: [],
  ...overrides,
});

const rentDays = (of: RentTerms, until: string) => rentLines(of, until).map(({ on }) => on);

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

describe('the days of a month that they pay for', () => {
  const stay = { startsOn: '2026-01-15', endsOn: '2027-01-14', movedOutOn: null, isRenewal: false };

  it.each([
    ['from the day they move in', stay, { from: '2026-01-15', through: '2026-01-31' }],
    ['all of it when they start on the 1st', { ...stay, startsOn: '2026-01-01' }, null],
    ['all of it when a renewal goes on from the lease before', { ...stay, isRenewal: true }, null],
  ])('are %s', (_, one, days) => {
    expect(firstPart(one)).toEqual(days);
  });

  it.each([
    [
      'up to the day they leave',
      { ...stay, movedOutOn: '2027-01-14' },
      { from: '2027-01-01', through: '2027-01-14' },
    ],
    [
      'up to the end of the lease when they leave before it',
      { ...stay, movedOutOn: '2027-01-10' },
      { from: '2027-01-01', through: '2027-01-14' },
    ],
    [
      'up to the day they leave when they stayed on after the end',
      { ...stay, movedOutOn: '2027-03-20' },
      { from: '2027-03-01', through: '2027-03-20' },
    ],
    [
      'only the days in between when they come and go in one month',
      { ...stay, endsOn: null, movedOutOn: '2026-01-20' },
      { from: '2026-01-15', through: '2026-01-20' },
    ],
    [
      'all of it when the lease runs on',
      { ...stay, movedOutOn: '2026-10-10' },
      { from: '2026-10-01', through: '2026-10-31' },
    ],
    ['nothing new when they leave on its last day', { ...stay, movedOutOn: '2027-01-31' }, null],
    ['nothing new while they stay', stay, null],
    ['nothing new when they never came', { ...stay, movedOutOn: '2026-01-02' }, null],
    [
      'nothing new for a renewal that started in that month',
      { ...stay, endsOn: null, isRenewal: true, movedOutOn: '2026-01-20' },
      null,
    ],
  ])('are %s', (_, one, days) => {
    expect(lastPart(one)).toEqual(days);
  });

  it('cost their share of the rent, to the cent', () => {
    const january = shareOf(185_000, { from: '2026-01-15', through: '2026-01-31' });
    const february = shareOf(185_000, { from: '2028-02-01', through: '2028-02-14' });
    expect([january, february]).toEqual([101_452, 89_310]);
  });

  it('add up to one whole month over a lease that starts in the middle of one', () => {
    const first = shareOf(185_000, { from: '2026-01-15', through: '2026-01-31' });
    const last = shareOf(185_000, { from: '2027-01-01', through: '2027-01-14' });
    expect(first + last).toBe(185_000);
  });
});

describe('rent for a part of a month', () => {
  const first = { from: '2026-10-15', through: '2026-10-31', on: '2026-10-15', cents: 101_452 };
  const last = { from: '2026-12-01', through: '2026-12-14', on: '2026-12-01', cents: 83_548 };

  it('takes the place of that month’s rent', () => {
    const parts = [first, last];
    const lines = rentLines(terms({ countFrom: '2026-10-15', lastDay: '2026-12-14', parts }), TODAY);
    expect(lines.map(({ on, cents, days }) => [on, cents, days?.through ?? null])).toEqual([
      ['2026-10-15', 101_452, '2026-10-31'],
      ['2026-11-01', 185_000, null],
      ['2026-12-01', 83_548, '2026-12-14'],
    ]);
  });

  it('is due on the first day, also when the usual day comes later', () => {
    const of = terms({ countFrom: '2026-10-03', dueDay: 5, parts: [{ ...first, on: '2026-10-03' }] });
    expect(rentDays(of, '2026-11-30')).toEqual(['2026-10-03', '2026-11-05']);
  });

  it('isn’t there when the books begin later', () => {
    expect(rentDays(terms({ countFrom: '2026-11-01', parts: [first] }), '2026-11-30')).toEqual([
      '2026-11-01',
    ]);
  });

  it('isn’t there when the owner asks nothing for it', () => {
    const of = terms({ countFrom: '2026-10-15', parts: [{ ...first, cents: 0 }] });
    expect(rentDays(of, '2026-11-30')).toEqual(['2026-11-01']);
  });

  it('counts as the next rent before they move in', () => {
    const of = terms({ countFrom: '2026-10-15', parts: [first] });
    expect(nextRentDay(of, '2026-10-01')).toBe('2026-10-15');
  });

  it('is late like any other rent', () => {
    const of = terms({ countFrom: '2026-10-15', parts: [first] });
    expect(standingOf(of, [], '2026-10-19')).toMatchObject({
      balanceCents: 101_452,
      openSince: '2026-10-15',
      isLate: true,
    });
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
