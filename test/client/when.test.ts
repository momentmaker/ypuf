import { describe, expect, it } from 'vitest';
import type { BillNeed, Need, PageNeed, ReceiptNeed } from '../../src/shared/home.ts';
import { putOffTo, waitsUntil } from '../../src/shared/when.ts';

const TODAY = '2026-12-26';
const bill = (more: Partial<BillNeed> = {}): BillNeed => ({
  kind: 'bill',
  id: 'b1',
  title: 'Landlord insurance',
  amount: '2580.00',
  estimate: null,
  due: '2027-01-14',
  category: 'insurance',
  isAdded: false,
  ...more,
});
const page = (kind: PageNeed['kind'], more: Partial<PageNeed> = {}): PageNeed => ({
  kind,
  id: 'p1',
  recordId: 'p1',
  title: 'Something',
  amount: null,
  due: null,
  since: null,
  ...more,
});
const receipt = (spentOn: string): ReceiptNeed => ({
  kind: 'receipt',
  id: 'r1',
  title: 'New AC',
  amount: '7850.00',
  due: null,
  spentOn,
});
const reminded = (lastSentAt: string | null) =>
  page('rent', { due: '2026-12-14', amount: '745.00', reminder: { phones: [], body: '', lastSentAt } });

describe('when ypuf asks', () => {
  it.each<[string, Need, string | null]>([
    ['a bill, a week before it’s due', bill(), '2027-01-07'],
    ['a bill that is due this week', bill({ due: '2027-01-02' }), null],
    ['a late bill', bill({ due: '2026-12-20' }), null],
    ['property tax, two weeks before', bill({ category: 'taxes', due: '2027-01-31' }), '2027-01-17'],
    ['late rent', reminded(null), null],
    ['late rent after a reminder, three days later', reminded('2026-12-25T18:00:00Z'), '2026-12-28'],
    ['late rent after an old reminder', reminded('2026-12-20T18:00:00Z'), null],
    ['a deposit, two weeks before', page('deadline', { about: 'deposit', due: '2027-01-13' }), '2026-12-30'],
    ['new locks', page('deadline', { about: 'rekey', due: '2027-01-02' }), null],
    ['a lease that ends', page('deadline', { about: 'lease_end', due: '2027-02-12' }), null],
    [
      'a notice, on the day it’s over',
      page('deadline', { about: 'notice', due: '2026-12-29' }),
      '2026-12-29',
    ],
    ['a hearing, a week before', page('hearing', { due: '2027-01-20' }), '2027-01-13'],
    ['a protest, 30 days before', page('protest', { due: '2027-02-05' }), '2027-01-06'],
    ['a repair', page('repair', { since: TODAY }), null],
    ['a signature', page('signing', { since: '2026-12-25' }), null],
    ['somebody who applied', page('application', { due: '2027-01-02' }), null],
    ['a new receipt, while it’s still in a pocket', receipt('2026-12-24'), null],
    ['an older receipt, once it’s tax time', receipt('2026-08-09'), '2027-01-02'],
  ])('is right for %s', (_, need, day) => {
    expect(waitsUntil(need, TODAY, null)).toBe(day);
  });

  it('is all through tax time for a missing receipt, and not after it', () => {
    const days = ['2027-01-02', '2027-04-15', '2027-04-16'].map((day) =>
      waitsUntil(receipt('2026-08-09'), day, null),
    );
    expect(days).toEqual([null, null, '2028-01-02']);
  });

  it.each([
    ['2026-12-27', '2026-12-27'],
    ['2026-12-26', null],
  ])('is when the owner said, until that day comes: %s', (putOff, day) => {
    expect(waitsUntil(reminded(null), TODAY, putOff)).toBe(day);
  });

  it('is never before both the rule and the owner say so', () => {
    expect(waitsUntil(bill(), TODAY, '2026-12-27')).toBe('2027-01-07');
  });
});

describe('putting something off', () => {
  it.each<[string, Need, string]>([
    ['late rent', reminded(null), '2026-12-27'],
    ['what has no day', page('repair'), '2026-12-27'],
    ['what is due soon', page('application', { due: '2027-01-02' }), '2026-12-27'],
    ['what is due in weeks', page('deadline', { about: 'lease_end', due: '2027-02-12' }), '2027-01-02'],
  ])('is until the day that makes sense for %s', (_, need, day) => {
    expect(putOffTo(need, TODAY)).toBe(day);
  });

  it.each<[string, Need]>([
    ['a deposit', page('deadline', { about: 'deposit', due: TODAY })],
    ['new locks', page('deadline', { about: 'rekey', due: '2026-12-24' })],
    ['an answer to somebody who applied', page('application', { due: TODAY })],
    ['a protest', page('protest', { due: TODAY })],
    ['a hearing', page('hearing', { due: TODAY })],
  ])('is no other day once the law’s day is here: %s', (_, need) => {
    expect(putOffTo(need, TODAY)).toBeNull();
  });

  it('never waits past a day that the law sets, whatever the owner said', () => {
    // #given
    const applied = page('application', { due: '2026-12-28' });
    // #then
    expect([
      waitsUntil(applied, TODAY, '2027-01-20'),
      waitsUntil(applied, '2026-12-28', '2027-01-20'),
    ]).toEqual(['2026-12-28', null]);
  });

  it('never lets a question from an AI run out unanswered', () => {
    // #given
    const request = (due: string): Need => ({
      kind: 'request',
      id: 'q1',
      title: 'Delete an expense',
      amount: null,
      due,
      agent: 'Claude',
    });
    const [tonight, tomorrowMorning, inDays] = [
      '2026-12-27T01:00:00Z',
      '2026-12-27T14:00:00Z',
      '2026-12-30T01:00:00Z',
    ].map(request) as [Need, Need, Need];
    // #then
    expect([tonight, tomorrowMorning, inDays].map((need) => putOffTo(need, TODAY))).toEqual([
      null,
      null,
      '2026-12-27',
    ]);
    expect(waitsUntil(inDays, TODAY, '2027-01-20')).toBe('2026-12-29');
  });

  it('lets a bill wait past its day, because that is up to the owner', () => {
    expect(waitsUntil(bill({ due: TODAY }), TODAY, '2026-12-29')).toBe('2026-12-29');
  });
});
