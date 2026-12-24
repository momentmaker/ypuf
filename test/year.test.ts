import { describe, expect, it } from 'vitest';
import { isYearEnd, type YearInReview, yearLines, yearToShow } from '../src/shared/year.ts';
import {
  addMember,
  asAgent,
  asPerson,
  createUser,
  leaseInput,
  propertyInput,
  type TestUser,
} from './support.ts';

/** One lease that started in October 2026, one repair, one bill, one other expense, one message, and rent twice. */
async function aYear(sam: TestUser) {
  const { clusterId } = sam;
  const call = asPerson(sam);
  const { id: propertyId } = await call('create_property', propertyInput(clusterId));
  const { id: leaseId } = await call('create_lease', leaseInput(propertyId));
  await call('record_payment', { leaseId, paidOn: '2026-10-01', amount: '1850.00' });
  await call('record_payment', { leaseId, paidOn: '2026-11-01', amount: '1850.00' });
  const { id: repairId } = await asAgent(sam)('create_repair', { propertyId, title: 'Sink leaks' });
  await call('finish_repair', { repairId, doneOn: '2026-11-03', cost: '185.00' });
  const bill = { propertyId, title: 'HOA dues', category: 'other', amount: '185.00', dueOn: '2026-11-02' };
  const { id: billId } = await call('create_bill', bill);
  await call('pay_bill', { billId, paidOn: '2026-11-02' });
  await call('create_expense', {
    clusterId,
    propertyId,
    spentOn: '2026-11-05',
    amount: '24.50',
    category: 'supplies',
  });
  const { id: messageId } = await call('draft_message', { leaseId, subject: 'Hi', body: 'Hello' });
  await call('mark_message_sent', { messageId });
}

describe('the year', () => {
  it('counts what was taken care of', async () => {
    const sam = await createUser();
    await aYear(sam);
    expect(await asPerson(sam)('get_year')).toEqual({
      year: 2026,
      total: 7,
      handled: expect.arrayContaining([
        { kind: 'payment', count: 2 },
        { kind: 'expense', count: 1 },
        { kind: 'bill', count: 1 },
        { kind: 'repair', count: 1 },
        { kind: 'message', count: 1 },
        { kind: 'lease', count: 1 },
      ]),
      rent: '3700.00',
      agentCount: 1,
      firstYear: 2026,
    });
  });

  it('leaves out other years', async () => {
    const sam = await createUser();
    await aYear(sam);
    expect(await asPerson(sam)('get_year', { year: 2025 })).toMatchObject({
      total: 0,
      handled: [],
      rent: '0.00',
      firstYear: 2026,
    });
  });

  it('covers what others share, and nothing else', async () => {
    // #given
    const sam = await createUser();
    await aYear(sam);
    const [ana, stranger] = [await createUser('Ana'), await createUser('Stranger')];
    await addMember(sam.clusterId, ana, 'viewer');
    // #when
    const years = await Promise.all([ana, stranger].map((person) => asPerson(person)('get_year')));
    // #then
    expect(years.map(({ total }) => total)).toEqual([7, 0]);
  });

  it.each([
    ['2027-01-02', 2026],
    ['2027-02-28', 2026],
    ['2027-03-01', 2027],
    ['2026-12-24', 2026],
  ])('that people look at on %s is %i', (today, year) => {
    expect(yearToShow(today)).toBe(year);
  });
});

describe('the end of the year', () => {
  it.each([
    ['2026-12-23', false],
    ['2026-12-24', true],
    ['2027-01-31', true],
    ['2027-02-01', false],
  ])('on %s is %s', (today, isEnd) => {
    expect(isYearEnd(today)).toBe(isEnd);
  });
});

describe('the lines on the picture', () => {
  const review: YearInReview = {
    year: 2026,
    total: 41,
    handled: [
      { kind: 'bill', count: 22 },
      { kind: 'repair', count: 18 },
      { kind: 'lease', count: 1 },
    ],
    rent: '122785.40',
    agentCount: 9,
    firstYear: 2025,
  };

  it('say what came in, and what a manager would have kept', () => {
    expect(yearLines(review, true)).toEqual([
      { number: '41', words: 'things handled' },
      { number: '$122,785', words: 'in rent came in' },
      { number: '$12,279', words: 'a manager at 10% would have kept' },
    ]);
  });

  it('say what was done instead, for people who keep the money to themselves', () => {
    expect(yearLines(review, false)).toEqual([
      { number: '41', words: 'things handled' },
      { number: '22', words: 'bills paid' },
      { number: '18', words: 'repairs done' },
    ]);
  });

  it('leave out the money in a year without rent', () => {
    expect(yearLines({ ...review, rent: '0.00' }, true)).toHaveLength(3);
    expect(yearLines({ ...review, rent: '0.00' }, true)[1]?.words).toBe('bills paid');
  });
});
