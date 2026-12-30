import { describe, expect, it } from 'vitest';
import { type LeaseBooks, lastRents, lateBefore, rentHistory } from '../src/shared/rent-history.ts';

const TODAY = '2026-12-23';

const books = (
  overrides: Partial<LeaseBooks['terms']> = {},
  entries: LeaseBooks['entries'] = [],
): LeaseBooks => ({
  terms: {
    rentCents: 185_000,
    dueDay: 1,
    countFrom: '2026-10-01',
    graceDays: 3,
    lastDay: null,
    parts: [],
    ...overrides,
  },
  entries,
});
const paid = (on: string, cents = 185_000) => ({ kind: 'payment' as const, on, cents, note: null });
const fee = (on: string, cents = 7_500) => ({ kind: 'late_fee' as const, on, cents, note: null });

describe('rent for a judge', () => {
  it('goes line by line, with what is open after each', () => {
    const { lines } = rentHistory([books({}, [paid('2026-10-02'), paid('2026-11-20', 100_000)])], TODAY);
    expect(lines.map(({ on, what, balanceCents }) => [on, what, balanceCents])).toEqual([
      ['2026-10-01', 'rent', 185_000],
      ['2026-10-02', 'payment', 0],
      ['2026-11-01', 'rent', 185_000],
      ['2026-11-20', 'payment', 85_000],
      ['2026-12-01', 'rent', 270_000],
    ]);
  });

  it('leaves out fees, and lets what they paid count for the rent first', () => {
    // #given
    const entries = [paid('2026-10-02'), fee('2026-11-05'), paid('2026-11-10', 192_500)];
    // #when
    const { lines, unpaidCents, unpaidSince } = rentHistory([books({}, entries)], TODAY);
    // #then
    expect([lines.some(({ cents }) => cents === 7_500), unpaidCents, unpaidSince]).toEqual([
      false,
      177_500,
      '2026-12-01',
    ]);
  });

  it('counts a part of a month as rent, and knows which days it is for', () => {
    // #given
    const part = { from: '2026-11-15', through: '2026-11-30', on: '2026-11-15', cents: 98_667 };
    // #when
    const { lines, unpaidCents } = rentHistory([books({ countFrom: '2026-11-15', parts: [part] })], TODAY);
    // #then
    expect([lines.map(({ cents, days }) => [cents, days?.from ?? null]), unpaidCents]).toEqual([
      [
        [98_667, '2026-11-15'],
        [185_000, null],
      ],
      283_667,
    ]);
  });

  it('is nothing when they are ahead', () => {
    const { unpaidCents, unpaidSince } = rentHistory([books({}, [paid('2026-10-01', 900_000)])], TODAY);
    expect([unpaidCents, unpaidSince]).toEqual([0, null]);
  });

  it('doesn’t count rent that is due today', () => {
    const { unpaidCents } = rentHistory([books({ countFrom: '2026-12-01' })], '2026-12-01');
    expect(unpaidCents).toBe(0);
  });

  it('goes on over a renewal, with the new rent', () => {
    // #given
    const first = books({ lastDay: '2026-10-31' }, [paid('2026-10-01')]);
    const second = books({ countFrom: '2026-11-01', rentCents: 190_000 }, [paid('2026-11-02', 190_000)]);
    // #then
    const { lines, unpaidCents, countFrom } = rentHistory([first, second], TODAY);
    expect([lines.map(({ cents }) => cents), unpaidCents, countFrom]).toEqual([
      [185_000, 185_000, 190_000, 190_000, 190_000],
      190_000,
      '2026-10-01',
    ]);
  });
});

describe('rent that was late', () => {
  const { late } = rentHistory(
    [books({}, [paid('2026-10-04'), paid('2026-11-02', 100_000), paid('2026-11-12', 85_000)])],
    TODAY,
  );

  it('is what came after the days of grace, or not at all', () => {
    expect(late).toEqual([
      { dueOn: '2026-11-01', paidOn: '2026-11-12', daysLate: 11 },
      { dueOn: '2026-12-01', paidOn: null, daysLate: 22 },
    ]);
  });

  it('only counts as before when it was in a month before the notice', () => {
    const dues = (givenOn: string) => lateBefore({ late }, givenOn).map(({ dueOn }) => dueOn);
    expect([dues('2026-12-10'), dues('2026-11-30')]).toEqual([['2026-11-01'], []]);
  });
});

describe('the last rents', () => {
  const statesOf = (lease: LeaseBooks, today = TODAY) => lastRents(lease, today).map(({ state }) => state);

  it('were on time, late but paid, or are still open', () => {
    const payments = [paid('2026-10-04'), paid('2026-11-12')];
    expect(lastRents(books({}, payments), TODAY)).toEqual([
      { on: '2026-10-01', state: 'on_time', paidOn: '2026-10-04' },
      { on: '2026-11-01', state: 'paid_late', paidOn: '2026-11-12' },
      { on: '2026-12-01', state: 'late', paidOn: null },
    ]);
  });

  it('say the day the last of it came, also when that was early', () => {
    const payments = [paid('2026-09-28'), paid('2026-10-30', 85_000), paid('2026-11-02', 100_000)];
    expect(lastRents(books({}, payments), TODAY).map(({ paidOn }) => paidOn)).toEqual([
      '2026-09-28',
      '2026-11-02',
      null,
    ]);
  });

  it('aren’t late during the days of grace', () => {
    expect(statesOf(books({ countFrom: '2026-12-01' }), '2026-12-04')).toEqual(['open']);
    expect(statesOf(books({ countFrom: '2026-12-01' }), '2026-12-05')).toEqual(['late']);
  });

  it('are open as long as a part of them is', () => {
    const payments = [paid('2026-10-01'), paid('2026-11-01'), paid('2026-12-01', 184_999)];
    expect(statesOf(books({}, payments)).at(-1)).toBe('late');
  });

  it('stay on time when only a late fee is open', () => {
    const entries = [paid('2026-10-01'), paid('2026-11-01'), paid('2026-12-01'), fee('2026-12-10')];
    expect(statesOf(books({}, entries))).toEqual(['on_time', 'on_time', 'on_time']);
  });

  it('are twelve at most, and the newest is last', () => {
    const dues = lastRents(books({ countFrom: '2024-01-01' }), TODAY).map(({ on }) => on);
    expect([dues.length, dues[0], dues.at(-1)]).toEqual([12, '2026-01-01', '2026-12-01']);
  });
});
