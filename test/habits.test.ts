import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { payDueBills } from '../src/server/autopay.ts';
import { fileReceipts } from '../src/server/filing.ts';
import type { HomeProperty, OfferNeed } from '../src/shared/home.ts';
import type { ReceiptRead } from '../src/shared/receipt-reading.ts';
import { JPEG } from './samples.ts';
import {
  addMember,
  asAgent,
  asPerson,
  contextFor,
  createUser,
  errorCode,
  leaseInput,
  PAINT_READ,
  propertyInput,
  sendFile,
  type TestUser,
} from './support.ts';

type Caller = ReturnType<typeof asPerson>;

const TODAY = '2026-12-23';
const NOW = new Date('2026-12-23T18:00:00Z');
const HOUR = 3_600_000;
const on = (day: string) => new Date(`${day}T18:00:00Z`);

/** The hourly run looks at everybody's receipts. */
beforeEach(async () => {
  await env.DB.prepare('DELETE FROM habits').run();
});

async function setUp() {
  const sam = await createUser('Sam Rivera');
  const { clusterId } = sam;
  const call = asPerson(sam);
  const { id: propertyId } = await call('create_property', propertyInput(clusterId));
  return { sam, clusterId, call, propertyId: propertyId as string };
}

const offersIn = async (call: Caller, today = TODAY): Promise<OfferNeed[]> => {
  const { homes }: { homes: HomeProperty[] } = await call('get_home', { today });
  return homes.flatMap(({ needs }) => needs.filter((need) => need.kind === 'offer'));
};

type Paid = { due: string; paidOn: string };

const ON_TIME: Paid[] = [
  { due: '2026-10-05', paidOn: '2026-10-05' },
  { due: '2026-11-05', paidOn: '2026-11-04' },
  { due: '2026-12-05', paidOn: '2026-12-07' },
];

async function payDues(call: Caller, propertyId: string, times: Paid[] = ON_TIME, amounts: string[] = []) {
  const [first] = times;
  if (!first) return;
  const { id } = await call('create_bill', {
    propertyId,
    title: 'HOA dues',
    category: 'other',
    amount: '285.00',
    dueOn: first.due,
    everyMonths: 1,
  });
  let billId: string = id;
  for (const [i, { due, paidOn }] of times.entries()) {
    const amount = amounts[i];
    if (amount) await call('update_bill', { billId, amount });
    await call('pay_bill', { billId, paidOn });
    const bills: { id: string; dueOn: string; expenseId: string | null }[] = await call('list_bills', {
      clusterId: (await call('get_property', { propertyId })).clusterId,
    });
    billId = bills.find((bill) => bill.expenseId === null && bill.dueOn > due)?.id ?? '';
  }
  return billId;
}

describe('a bill that gets paid on its day, time after time', () => {
  it('is offered once, after three times', async () => {
    // #given
    const { call, propertyId } = await setUp();
    const billId = await payDues(call, propertyId, ON_TIME.slice(0, 2));
    const afterTwo = await offersIn(call);
    // #when
    await call('pay_bill', { billId, paidOn: '2026-12-05' });
    // #then
    expect([afterTwo, await offersIn(call)]).toMatchObject([
      [],
      [{ title: 'HOA dues', amount: '285.00', offer: { kind: 'bill', everyMonths: 1 } }],
    ]);
  });

  it.each<[string, Paid[], string[]]>([
    ['was late once', [...ON_TIME.slice(0, 2), { due: '2026-12-05', paidOn: '2026-12-09' }], []],
    ['changed its amount', ON_TIME, ['', '', '290.00']],
  ])('isn’t offered when it %s', async (_, times, amounts) => {
    const { call, propertyId } = await setUp();
    await payDues(call, propertyId, times, amounts);
    expect(await offersIn(call)).toEqual([]);
  });

  it('isn’t offered when something else was paid than the bill said', async () => {
    // #given
    const { call, clusterId, propertyId } = await setUp();
    await payDues(call, propertyId);
    const { expenses } = await call('list_expenses', { clusterId, year: 2026 });
    // #when
    await call('update_expense', { expenseId: expenses[0].id, amount: '312.00' });
    // #then
    expect(await offersIn(call)).toEqual([]);
  });

  it('isn’t offered while the next one is late, because a yes would call that one paid', async () => {
    const { call, propertyId } = await setUp();
    await payDues(call, propertyId);
    expect([await offersIn(call, '2027-01-04'), await offersIn(call, '2027-01-05')]).toMatchObject([
      [{}],
      [],
    ]);
  });

  it('can be answered in the evening, when it’s tomorrow already in other time zones', async () => {
    // #given
    const { sam, call, clusterId, propertyId } = await setUp();
    const offerId = await payDues(call, propertyId);
    const evening = asPerson(sam, { now: new Date('2027-01-05T01:00:00Z') });
    const offers = await offersIn(evening, '2027-01-04');
    // #when
    const answer = await errorCode(evening('answer_offer', { clusterId, offerId, isYes: true }));
    // #then
    expect([offers, answer]).toMatchObject([[{ id: offerId }], 'no error']);
  });

  it('stays off when somebody else said no in the same moment', async () => {
    // #given
    const { sam, call, clusterId, propertyId } = await setUp();
    const offerId = (await payDues(call, propertyId)) ?? '';
    const answers = [false, true].map((isYes) =>
      errorCode(asPerson(sam)('answer_offer', { clusterId, offerId, isYes })),
    );
    // #when
    const outcomes = await Promise.all(answers);
    // #then
    const bill = (await call('list_bills', { clusterId })).find(({ id }: { id: string }) => id === offerId);
    const saidYes = outcomes[1] === 'no error';
    expect([outcomes.toSorted(), bill.paysItself]).toEqual([['conflict', 'no error'], saidYes]);
  });

  it('writes itself down after a yes, and not after taking that back', async () => {
    // #given
    const { call, clusterId, propertyId } = await setUp();
    const billId = await payDues(call, propertyId);
    const paysItself = async () =>
      (await call('list_bills', { clusterId })).find((bill: { id: string }) => bill.id === billId).paysItself;
    // #when
    const { habitId } = await call('answer_offer', { clusterId, offerId: billId, isYes: true });
    const after = await paysItself();
    await call('take_back_answer', { clusterId, habitId });
    // #then
    expect([after, await paysItself()]).toEqual([true, false]);
    expect(await offersIn(call)).toHaveLength(1);
  });

  it('stays on the list once a payment was taken back, now and next month', async () => {
    // #given
    const { call, clusterId, propertyId } = await setUp();
    const monthly = { propertyId, title: 'HOA dues', category: 'other', amount: '285.00', everyMonths: 1 };
    const { id: billId } = await call('create_bill', { ...monthly, dueOn: '2026-12-20', paysItself: true });
    const runAt = (day: string) => {
      const { actor: _, ...base } = contextFor({ userId: '', agentName: null, canWrite: false }, on(day));
      return payDueBills(base);
    };
    for (const day of [TODAY, '2027-01-21', '2027-02-21']) await runAt(day);
    const spent = async () => (await call('list_expenses', { clusterId })).expenses.length;
    const before = await spent();
    // #when
    await call('take_back_bill', { billId });
    await runAt('2027-03-25');
    // #then
    const bills: { paysItself: boolean; expenseId: string | null }[] = await call('list_bills', {
      clusterId,
    });
    const open = bills.filter(({ expenseId }) => expenseId === null).map(({ paysItself }) => paysItself);
    expect([before, await spent(), open]).toEqual([3, 2, [false, false]]);
  });

  it('is never offered again after a no, not even for the next one in line', async () => {
    // #given
    const { call, clusterId, propertyId } = await setUp();
    const billId = await payDues(call, propertyId);
    // #when
    await call('answer_offer', { clusterId, offerId: billId, isYes: false });
    await call('pay_bill', { billId, paidOn: '2027-01-05' });
    // #then
    expect(await offersIn(call, '2027-01-20')).toEqual([]);
  });

  it('can’t be answered by an AI, or by somebody who may only look', async () => {
    // #given
    const { sam, call, clusterId, propertyId } = await setUp();
    const offerId = await payDues(call, propertyId);
    const ana = await createUser();
    await addMember(clusterId, ana, 'viewer');
    const answer = { clusterId, offerId, isYes: true };
    // #then
    expect([
      await errorCode(asAgent(sam)('answer_offer', answer)),
      await errorCode(asPerson(ana)('answer_offer', answer)),
      await offersIn(asPerson(ana)),
    ]).toEqual(['forbidden', 'forbidden', []]);
  });
});

describe('writing to late tenants, time after time', () => {
  async function remindThreeTimes(tenants?: object[]) {
    const place = await setUp();
    const { id: leaseId } = await place.call(
      'create_lease',
      leaseInput(place.propertyId, {
        startsOn: '2026-09-01',
        countFrom: '2026-09-01',
        ...(tenants && { tenants }),
      }),
    );
    for (const day of ['2026-10-05', '2026-11-06', '2026-12-09']) {
      const then = asPerson(place.sam, { now: on(day) });
      const { id: messageId } = await then('draft_usual_message', { leaseId, about: { kind: 'late_rent' } });
      await then('mark_message_sent', { messageId });
    }
    return place;
  }

  it('is offered with the days that the owner usually waits', async () => {
    const { call, clusterId } = await remindThreeTimes();
    expect(await offersIn(call)).toMatchObject([{ id: clusterId, offer: { kind: 'reminders', days: 5 } }]);
  });

  it('isn’t offered when no tenant has an email address', async () => {
    const { call } = await remindThreeTimes([{ name: 'Dana Ruiz', email: null, phone: '512-555-0142' }]);
    expect(await offersIn(call)).toEqual([]);
  });

  it('turns on with a yes, and leaves the other rules alone', async () => {
    // #given
    const { call, clusterId } = await remindThreeTimes();
    await call('set_message_rules', { clusterId, warnsOfFreeze: true });
    // #when
    const { habitId } = await call('answer_offer', { clusterId, offerId: clusterId, isYes: true });
    const rules = await call('get_house_rules', { clusterId });
    await call('take_back_answer', { clusterId, habitId });
    // #then
    expect([rules, await call('get_house_rules', { clusterId })]).toMatchObject([
      { reminderDays: 5, warnsOfFreeze: true, remindsSigners: true },
      { reminderDays: null, warnsOfFreeze: true },
    ]);
  });
});

describe('receipts from the same store', () => {
  async function addReceipt(user: TestUser, name = 'IMG_1.jpg'): Promise<string> {
    const { clusterId } = user;
    const { uploadUrl } = await asPerson(user)('create_upload', { clusterId, kind: 'receipt', name });
    return (await sendFile(uploadUrl, JPEG)).id;
  }

  async function fileThree(more: Record<string, unknown>[] = []) {
    const place = await setUp();
    const { sam, call, clusterId, propertyId } = place;
    await call('set_receipt_reading', { isOn: true });
    for (const i of [0, 1, 2]) {
      const { id: expenseId } = await call('create_expense', {
        clusterId,
        propertyId,
        spentOn: `2026-0${i + 7}-12`,
        vendor: 'Hill Country Paint',
        category: 'repairs',
        name: 'Paint',
        amount: '60.00',
        ...more[i],
      });
      await call('update_file', { fileId: await addReceipt(sam), expenseId });
    }
    const reads: string[] = [];
    const run = (read: Partial<ReceiptRead> = {}, hoursLater = 2) => {
      const now = new Date(NOW.getTime() + hoursLater * HOUR);
      const { actor: _, ...base } = contextFor({ userId: '', agentName: null, canWrite: false }, now);
      const readReceipt = async () => {
        reads.push('one');
        return { ...PAINT_READ, ...read };
      };
      return fileReceipts({ ...base, readReceipt });
    };
    const inMailbox = async () => (await call('get_home', { today: TODAY })).mailbox.unfiledReceipts;
    return { ...place, run, reads, inMailbox };
  }

  async function sayYes(place: Awaited<ReturnType<typeof fileThree>>) {
    const { call, clusterId } = place;
    const [offer] = await offersIn(call);
    return (await call('answer_offer', { clusterId, offerId: offer?.id, isYes: true })).habitId as string;
  }

  it('are offered when they went to the same place three times', async () => {
    const { call } = await fileThree();
    expect(await offersIn(call)).toMatchObject([
      { title: 'Hill Country Paint', offer: { kind: 'store', category: 'repairs', name: 'Paint' } },
    ]);
  });

  it.each<[string, Record<string, unknown>[]]>([
    ['one was another kind of cost', [{ category: 'supplies', name: 'Tools' }]],
    ['they are improvements', [0, 1, 2].map(() => ({ category: 'improvement', name: null }))],
    ['one was for all rentals', [{ propertyId: null }]],
  ])('aren’t offered when %s', async (_, more) => {
    const { call } = await fileThree(more);
    expect(await offersIn(call)).toEqual([]);
  });

  it('aren’t offered while receipt reading is off', async () => {
    const { call } = await fileThree();
    await call('set_receipt_reading', { isOn: false });
    expect(await offersIn(call)).toEqual([]);
  });

  it('file themselves after a yes, with the receipt attached and a line in the log', async () => {
    // #given
    const place = await fileThree();
    const { sam, call, clusterId, propertyId, run, inMailbox } = place;
    await sayYes(place);
    const fileId = await addReceipt(sam);
    // #when
    await run();
    // #then
    const { expenses } = await call('list_expenses', { clusterId, year: 2026 });
    expect(expenses.slice(0, 1)).toMatchObject([
      {
        vendor: 'Hill Country Paint',
        amount: '86.42',
        name: 'Paint',
        propertyId,
        spentOn: '2026-12-20',
        fileCount: 1,
      },
    ]);
    const files = await call('list_files', { clusterId, expenseId: expenses[0].id });
    expect([files.map((file: { id: string }) => file.id), await inMailbox()]).toEqual([[fileId], 0]);
    expect((await call('get_home', { today: TODAY })).handled).toMatchObject([
      { agent: 'ypuf', summary: 'File receipt from Hill Country Paint, $86.42, Paint' },
    ]);
  });

  it.each<[string, Partial<ReceiptRead>]>([
    ['the amount is a guess', { unsure: ['amount'] }],
    ['it costs far more than before', { amount: '700.00' }],
    ['it looks like the same thing again', { amount: '60.00', spentOn: '2026-09-14' }],
    ['it’s from another store', { vendor: 'Lone Star Lumber' }],
  ])('stay in the mailbox when %s', async (_, read) => {
    const place = await fileThree();
    await sayYes(place);
    await addReceipt(place.sam);
    await place.run(read);
    expect(await place.inMailbox()).toBe(1);
  });

  it('stay in the mailbox once somebody took one back there', async () => {
    // #given
    const place = await fileThree();
    const { sam, call, run, inMailbox } = place;
    await sayYes(place);
    await addReceipt(sam);
    await run();
    const [{ expenseId }] = (await call('get_home', { today: TODAY })).handled;
    // #when
    await call('delete_expense', { expenseId, keepsReceipts: true });
    await run({}, 3);
    // #then
    expect(await inMailbox()).toBe(1);
  });

  it('stay in the mailbox when the owner took their own expense back', async () => {
    // #given
    const place = await fileThree();
    const { sam, call, clusterId, propertyId, run, inMailbox } = place;
    await sayYes(place);
    const { id: expenseId } = await call('create_expense', {
      clusterId,
      propertyId,
      spentOn: '2026-12-20',
      vendor: 'Hill Country Paint',
      category: 'repairs',
      amount: '86.42',
    });
    await call('update_file', { fileId: await addReceipt(sam), expenseId });
    // #when
    await call('delete_expense', { expenseId, keepsReceipts: true });
    await run();
    // #then
    expect(await inMailbox()).toBe(1);
  });

  it('get another try when something broke on the way', async () => {
    // #given
    const place = await fileThree();
    const { sam, run, inMailbox } = place;
    await sayYes(place);
    await addReceipt(sam);
    await env.DB.prepare(
      `CREATE TRIGGER broken BEFORE INSERT ON expenses BEGIN SELECT RAISE(ABORT, 'Out of order'); END`,
    ).run();
    await run().catch(() => {});
    await env.DB.prepare('DROP TRIGGER broken').run();
    // #when
    await run({}, 3);
    // #then
    expect(await inMailbox()).toBe(0);
  });

  it('aren’t offered for a store with a bill that comes again, because each one may be for that', async () => {
    // #given
    const { call, propertyId } = await fileThree();
    // #when
    await call('create_bill', {
      propertyId,
      title: 'Touch-ups',
      vendor: 'Hill Country Paint',
      category: 'repairs',
      amount: '60.00',
      dueOn: '2027-01-08',
      everyMonths: 1,
    });
    // #then
    expect(await offersIn(call)).toEqual([]);
  });

  it('stop filing themselves once their name counts as an improvement', async () => {
    // #given
    const place = await fileThree();
    const { sam, call, clusterId, run, inMailbox } = place;
    const habitId = await sayYes(place);
    const [paint] = await call('list_expense_names', { clusterId });
    // #when
    await call('update_expense_name', { nameId: paint.id, category: 'improvement' });
    await addReceipt(sam);
    await run({ category: null });
    // #then
    const [store] = (await call('get_habits', { clusterId })).stores;
    const turnOn = await errorCode(call('set_store_habit', { clusterId, habitId, isOn: true }));
    expect([store.isOn, await inMailbox(), turnOn]).toEqual([false, 1, 'invalid_input']);
  });

  it('are left alone for an hour, because the owner may be typing', async () => {
    const place = await fileThree();
    await sayYes(place);
    await addReceipt(place.sam);
    await place.run({}, 0.5);
    expect(await place.inMailbox()).toBe(1);
  });

  it('are looked at once, so that ones that stay don’t keep others waiting', async () => {
    // #given
    const place = await fileThree();
    const { sam, run, reads } = place;
    await sayYes(place);
    for (let i = 0; i < 22; i += 1) await addReceipt(sam);
    const elsewhere = { vendor: 'Lone Star Lumber' };
    // #when
    await run(elsewhere, 2);
    await run(elsewhere, 3);
    await run(elsewhere, 4);
    // #then
    expect(reads).toHaveLength(22);
  });

  it.each([
    ['from the same store', { vendor: 'hill country paint', amount: '300.00' }],
    ['over the same amount', { vendor: 'Someone else', amount: '86.42' }],
  ])('stay in the mailbox while a bill %s is open, which may be the same thing', async (_, bill) => {
    // #given
    const place = await fileThree();
    const { sam, call, propertyId, run, inMailbox } = place;
    await sayYes(place);
    await call('create_bill', {
      propertyId,
      title: 'Paint',
      category: 'repairs',
      dueOn: '2027-01-08',
      ...bill,
    });
    await addReceipt(sam);
    // #when
    await run();
    // #then
    expect(await inMailbox()).toBe(1);
  });

  it('follow the owner’s own names when those move or go together', async () => {
    // #given
    const place = await fileThree();
    const { call, clusterId } = place;
    await sayYes(place);
    const store = async () => (await call('get_habits', { clusterId })).stores[0];
    const [paint] = await call('list_expense_names', { clusterId });
    const { id: walls } = await call('create_expense_name', {
      clusterId,
      name: 'Walls',
      category: 'supplies',
    });
    // #when
    await call('update_expense_name', { nameId: paint.id, category: 'cleaning_maintenance' });
    const moved = await store();
    await call('delete_expense_name', { nameId: paint.id, moveToNameId: walls });
    // #then
    expect([moved, await store()]).toMatchObject([
      { name: 'Paint', category: 'cleaning_maintenance' },
      { name: 'Walls' },
    ]);
  });

  it('stay in the mailbox without a yes, and once it’s turned off', async () => {
    // #given
    const place = await fileThree();
    const { sam, call, clusterId, run, inMailbox } = place;
    await addReceipt(sam);
    await run();
    const before = await inMailbox();
    const habitId = await sayYes(place);
    await call('set_store_habit', { clusterId, habitId, isOn: false });
    // #when
    await run();
    // #then
    expect([before, await inMailbox()]).toEqual([1, 1]);
  });

  it('are in the list of what ypuf does, with the last time', async () => {
    // #given
    const place = await fileThree();
    const { sam, call, clusterId, run } = place;
    await sayYes(place);
    await addReceipt(sam);
    // #when
    await run();
    // #then
    expect((await call('get_habits', { clusterId })).stores).toMatchObject([
      { store: 'Hill Country Paint', name: 'Paint', isOn: true, lastAt: expect.any(String) },
    ]);
  });
});

describe('an offer', () => {
  it('comes alone, and not again on the day that one was answered', async () => {
    // #given
    const { call, clusterId, propertyId } = await setUp();
    const { id: otherId } = await call('create_property', propertyInput(clusterId, { street: '9 Elm St' }));
    await payDues(call, propertyId);
    await payDues(call, otherId);
    const [first, ...more] = await offersIn(call);
    // #when
    await call('answer_offer', { clusterId, offerId: first?.id, isYes: false });
    // #then
    expect([more, await offersIn(call), await offersIn(call, '2026-12-24')]).toMatchObject([[], [], [{}]]);
  });

  it('is over once something changed', async () => {
    const { call, clusterId, propertyId } = await setUp();
    const offerId = await payDues(call, propertyId);
    await call('update_bill', { billId: offerId, amount: '300.00' });
    expect(await errorCode(call('answer_offer', { clusterId, offerId, isYes: true }))).toBe('conflict');
  });
});
