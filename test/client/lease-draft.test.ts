import { describe, expect, it } from 'vitest';
import {
  asksForFirstMonth,
  asWritten,
  emptyLease,
  fillInLease,
  firstMonth,
  firstRentField,
  foundInLease,
  homeInLease,
  lastMonth,
  leaseFields,
  type TypedLease,
  typedLease,
} from '../../src/client/lease-draft.ts';
import type { LeaseRead } from '../../src/shared/lease-reading.ts';
import type { Lease } from '../../src/shared/records.ts';

const READ: LeaseRead = {
  problem: null,
  tenants: [
    { name: 'Marcus Bell', email: 'marcus@example.com', phone: null },
    { name: 'Priya Shah', email: null, phone: '512-555-0186' },
  ],
  startsOn: '2019-02-01',
  endsOn: '2021-01-31',
  rent: '1825.00',
  dueDay: 1,
  graceDays: 4,
  deposit: '2095.00',
  petDeposit: '300.00',
  street: '118 Cedar Bend, Unit B',
  zip: '78626',
  notes: ['One dog is allowed.', 'Tenant mows the lawn.'],
  pages: { tenants: 1, rent: 7, deposit: 2 },
  unsure: ['deposit'],
};

const start = emptyLease();
const written = (read: Partial<LeaseRead> = {}) => asWritten(start, { ...READ, ...read });
const filled = (read: Partial<LeaseRead> = {}, typed: TypedLease = start) =>
  fillInLease(typed, start, written(read));
const found = (typed: TypedLease, read: Partial<LeaseRead> = {}) =>
  foundInLease(typed, start, { ...READ, ...read });

describe('filling in the form from a lease', () => {
  it('gives every field what the lease says', () => {
    expect(leaseFields(filled())).toEqual({
      tenants: READ.tenants,
      startsOn: '2019-02-01',
      endsOn: '2021-01-31',
      rent: '1825.00',
      dueDay: 1,
      graceDays: 4,
      deposit: '2095.00',
      notes: 'One dog is allowed.\nTenant mows the lawn.',
    });
  });

  it('keeps what somebody typed before', () => {
    const typed = { ...start, rent: '1900', notes: 'Nice people' };
    expect(filled({}, typed)).toMatchObject({ rent: '1900', notes: 'Nice people', startsOn: '2019-02-01' });
  });

  it('leaves alone what the lease doesn’t say', () => {
    const nothing = { tenants: [], rent: null, graceDays: null, notes: [] };
    expect(filled(nothing)).toMatchObject({ tenants: start.tenants, rent: '', graceDays: '3', notes: '' });
  });
});

describe('reading another lease after the wrong one', () => {
  const second = { tenants: [{ name: 'Bob Lee', email: null, phone: null }], rent: '1900.00', deposit: null };

  it('leaves nothing of the first', () => {
    const form = fillInLease(filled(), written(), written(second));
    expect([form.tenants.map(({ name }) => name), form.rent, form.deposit]).toEqual([
      ['Bob Lee'],
      '1900.00',
      '',
    ]);
  });

  it('keeps what somebody typed in between', () => {
    const typed = { ...filled(), notes: 'Nice people' };
    expect(fillInLease(typed, written(), written(second)).notes).toBe('Nice people');
  });
});

describe('where an answer came from', () => {
  it('is a page, and a mark on what to look at twice', () => {
    expect(found(filled())).toEqual({
      tenants: { page: 1 },
      startsOn: {},
      endsOn: {},
      rent: { page: 7 },
      dueDay: {},
      graceDays: {},
      deposit: { page: 2, doubt: 'check' },
    });
  });

  it('is settled once somebody changes it', () => {
    expect(found({ ...filled(), rent: '1900', deposit: '1795.00' })).not.toHaveProperty(['deposit', 'rent']);
  });

  it('says what the lease doesn’t', () => {
    const read = { rent: null, graceDays: null, deposit: null, endsOn: null };
    expect(found(filled(read), read)).toMatchObject({
      rent: { doubt: 'missing' },
      graceDays: { doubt: 'missing' },
      deposit: { doubt: 'missing' },
    });
  });

  it('asks about a last day that makes no sense, because without one it’s month to month', () => {
    const read = { endsOn: null, unsure: ['endsOn' as const] };
    expect(found(filled(read), read).endsOn).toEqual({ doubt: 'check' });
  });

  it('is no question when a lease from month to month has no last day', () => {
    const read = { endsOn: null };
    expect(found(filled(read), read).endsOn).toBeUndefined();
  });

  it('is no question when a lease says that there is no deposit', () => {
    const read = { deposit: '0.00', petDeposit: null, unsure: [] };
    expect(found(filled(read), read).deposit).toBeUndefined();
  });
});

describe('the home on a lease', () => {
  const homes = [
    { id: 'oakline', street: '2210 Oakline Avenue', city: 'Austin', zip: '78704' },
    { id: 'cedar', street: '118 Cedar Bend', city: 'Georgetown', zip: '78626' },
  ];

  it.each([
    [{}, 'cedar'],
    [{ street: '2210 Oakline Ave', zip: null }, 'oakline'],
    [{ street: '1 Somewhere Else' }, undefined],
    [{ street: null }, undefined],
  ])('is found among theirs: %o', (read, expected) => {
    expect(homeInLease({ ...READ, ...read }, homes)?.id).toBe(expected);
  });
});

describe('a month that isn’t a whole one, in the form', () => {
  const typed = { ...start, startsOn: '2027-01-15', rent: '1850' };
  const saved = {
    tenants: [],
    startsOn: '2027-01-15',
    endsOn: '2028-01-14',
    rent: '1850.00',
    firstRent: '1014.52',
    countFrom: '2027-01-15',
    renewsId: null,
    deposit: '0.00',
  } as unknown as Lease;

  it('says which days new tenants pay for, and how much', () => {
    expect(firstMonth(typed)).toEqual({
      days: { from: '2027-01-15', through: '2027-01-31' },
      amount: '1014.52',
    });
  });

  it.each([
    ['a whole month', { startsOn: '2027-01-01' }],
    ['no day yet', { startsOn: '' }],
    ['no rent yet', { rent: '' }],
  ])('says nothing with %s', (_, missing) => {
    expect(firstMonth({ ...typed, ...missing })).toBeNull();
  });

  it.each([
    ['the days', '', '1014.52'],
    ['what the owner typed', '$1,000', '1000'],
  ])('saves the amount for %s', (_, firstRent, amount) => {
    expect(firstRentField({ ...typed, firstRent })).toEqual({ firstRent: amount });
  });

  it('only shows a saved amount as typed when it isn’t the one by days', () => {
    const shown = ['1014.52', '900.00', null].map(
      (firstRent) => typedLease({ ...saved, firstRent }).firstRent,
    );
    expect(shown).toEqual(['', '900.00', '']);
  });

  it.each([
    ['asks', 'that has one', {}, true],
    ['doesn’t ask', 'from before ypuf counted days', { firstRent: null }, false],
    ['asks', 'once its first day is corrected', { firstRent: null, startsOn: '2027-01-10' }, true],
    ['doesn’t ask', 'whose books begin later', { countFrom: '2027-02-01' }, false],
    ['doesn’t ask', 'that renews another', { renewsId: 'r' }, false],
  ])('%s in a lease %s', (_asks, _which, fields, expected) => {
    expect(asksForFirstMonth({ ...saved, ...fields } as Lease, saved, '2026-12-24')).toBe(expected);
  });

  it.each([
    ['the days until they leave', '2028-01-14', '835.48'],
    ['the whole month when the lease runs on', '2027-06-10', '1850.00'],
  ])('asks tenants who leave for %s', (_, movedOutOn, amount) => {
    expect(lastMonth(saved, movedOutOn)?.amount).toBe(amount);
  });

  it('asks for no more than the first part of tenants who leave in the month they came', () => {
    expect(lastMonth(saved, '2027-01-20')).toMatchObject({ amount: '1014.52', runsOn: true });
  });

  it('asks again for the month they move in once the first day is corrected to an earlier one', () => {
    expect(asksForFirstMonth(saved, { startsOn: '2027-01-10' }, '2026-12-24')).toBe(true);
  });

  it('says nothing about a last month before the books begin', () => {
    expect(lastMonth({ ...saved, countFrom: '2027-07-01' }, '2027-06-10')).toBeNull();
  });
});
