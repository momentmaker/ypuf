import { describe, expect, it } from 'vitest';
import { monthsOf, monthToLookAt, monthWords } from '../../src/client/months.ts';
import type { LeaseDetail } from '../../src/shared/records.ts';

const TODAY = '2026-12-23';

const rents = (...days: string[]) => days.map((on) => ({ on, state: 'on_time' as const, paidOn: on }));
const monthsFrom = (first: string, count: number) =>
  Array.from({ length: count }, (_, i) => {
    const at = new Date(`${first}-01T00:00:00Z`);
    at.setUTCMonth(at.getUTCMonth() + i);
    return at.toISOString().slice(0, 10);
  });

const lease = (fields: Partial<LeaseDetail> = {}) =>
  ({
    startsOn: '2026-10-01',
    endsOn: '2027-09-30',
    leftOn: null,
    movedOutOn: null,
    renewsId: null,
    dueDay: 1,
    countFrom: '2026-10-01',
    graceDays: 2,
    rent: '1850.00',
    firstRent: null,
    lastRent: null,
    nextRentOn: '2027-01-01',
    lastRents: [
      { on: '2026-10-01', state: 'on_time', paidOn: '2026-09-29' },
      { on: '2026-11-01', state: 'paid_late', paidOn: '2026-11-12' },
      { on: '2026-12-01', state: 'late', paidOn: null },
    ],
    ledger: [
      { kind: 'late_fee', on: '2026-12-05', amount: '75.00', paid: '0.00', note: null, days: null },
      { kind: 'rent', on: '2026-12-01', amount: '1850.00', paid: '1000.00', note: null, days: null },
      { kind: 'rent', on: '2026-11-01', amount: '1850.00', paid: '1850.00', note: null, days: null },
      { kind: 'rent', on: '2026-10-01', amount: '1850.00', paid: '1850.00', note: null, days: null },
    ],
    ...fields,
  }) as LeaseDetail;

const shown = (fields: Partial<LeaseDetail>) => monthsOf(lease(fields)).map(({ on }) => on);

describe('the months of a lease', () => {
  it('are all of a year: the ones that are over and the ones to come', () => {
    const months = monthsOf(lease());
    expect(months.map(({ state }) => state)).toEqual([
      'on_time',
      'paid_late',
      'late',
      ...Array.from({ length: 9 }, () => 'to_come'),
    ]);
    expect(months.at(-1)?.on).toBe('2027-09-01');
  });

  it('are only the ones that are over when nobody knows how long they stay', () => {
    expect(shown({ endsOn: null })).toEqual(['2026-10-01', '2026-11-01', '2026-12-01']);
  });

  it('never are more than twelve, and the next three stay in sight', () => {
    const past = monthsFrom('2026-01', 12);
    const months = shown({ lastRents: rents(...past), endsOn: '2027-12-31' });
    expect([months.length, months[0], months.at(-1)]).toEqual([12, '2026-04-01', '2027-03-01']);
  });

  it('end when the tenants do', () => {
    const months = shown({ leftOn: '2027-01-15', movedOutOn: '2027-01-15', lastRent: '895.16' });
    expect(months).toEqual(['2026-10-01', '2026-11-01', '2026-12-01', '2027-01-01']);
    expect(shown({ nextRentOn: null })).toHaveLength(3);
  });

  it('have the usual day again after somebody moves in during a month', () => {
    const later = lease({
      startsOn: '2027-01-15',
      countFrom: '2027-01-15',
      endsOn: '2027-04-30',
      firstRent: '1014.52',
      nextRentOn: '2027-01-15',
      lastRents: [],
      ledger: [],
    });
    expect(monthsOf(later).map(({ on, amount }) => [on, amount])).toEqual([
      ['2027-01-15', '1014.52'],
      ['2027-02-01', '1850.00'],
      ['2027-03-01', '1850.00'],
      ['2027-04-01', '1850.00'],
    ]);
  });

  it('have the last days of somebody who leaves before the usual day', () => {
    const months = monthsOf(
      lease({
        dueDay: 15,
        leftOn: '2027-01-10',
        movedOutOn: '2027-01-10',
        lastRent: '596.77',
        nextRentOn: '2027-01-10',
      }),
    );
    expect(months.at(-1)).toMatchObject({ on: '2027-01-10', amount: '596.77' });
  });
});

describe('the month somebody looks at first', () => {
  it('is the oldest one that is open', () => {
    expect(monthToLookAt(monthsOf(lease()))?.on).toBe('2026-12-01');
  });

  it('is the newest one when everything is in', () => {
    const months = monthsOf(lease({ lastRents: rents('2026-10-01', '2026-11-01') }));
    expect(monthToLookAt(months)?.on).toBe('2026-11-01');
  });

  it('is the first one of a lease that starts later', () => {
    const later = lease({ lastRents: [], startsOn: '2027-02-01', nextRentOn: '2027-02-01' });
    expect(monthToLookAt(monthsOf(later))?.on).toBe('2027-02-01');
  });
});

describe('what a month says', () => {
  const words = (on: string, fields: Partial<LeaseDetail> = {}) => {
    const month = monthsOf(lease(fields)).find((one) => one.on === on);
    return month && monthWords(month, TODAY);
  };

  it.each([
    ['2026-10-01', '$1,850.00 came in on September 29.'],
    ['2026-11-01', '$1,850.00 came in on November 12. It was due November 1.'],
    ['2026-12-01', '$850.00 is late. It was due December 1.'],
    ['2027-01-01', '$1,850.00 is due January 1.'],
  ])('for the rent of %s', (on, said) => {
    expect(words(on)).toBe(said);
  });

  it('knows what they pay when they leave in the middle of a month', () => {
    const leaving = { leftOn: '2027-01-15', movedOutOn: '2027-01-15', lastRent: '895.16' };
    expect(words('2027-01-01', leaving)).toBe('$895.16 is due January 1.');
  });
});
