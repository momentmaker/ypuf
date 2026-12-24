import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { payDueBills } from '../src/server/autopay.ts';
import {
  asAgent,
  asPerson,
  type Caller,
  contextFor,
  createUser,
  errorCode,
  propertyInput,
  type TestUser,
} from './support.ts';

async function withBill(overrides: Record<string, unknown> = {}) {
  const sam = await createUser();
  const call = asPerson(sam);
  const property = await call('create_property', propertyInput(sam.clusterId));
  const bill = await call('create_bill', {
    propertyId: property.id,
    title: 'Property tax',
    category: 'taxes',
    amount: '6214.80',
    dueOn: '2027-01-31',
    ...overrides,
  });
  return { sam, call, propertyId: property.id as string, billId: bill.id as string };
}

const billsOf = (call: Caller, sam: TestUser) => call('list_bills', { clusterId: sam.clusterId });

const expensesOf = async (call: Caller, sam: TestUser) =>
  (await call('list_expenses', { clusterId: sam.clusterId })).expenses;

describe('bills', () => {
  it('keeps what was entered', async () => {
    const { sam, call, propertyId } = await withBill();
    expect(await billsOf(call, sam)).toMatchObject([
      { propertyId, title: 'Property tax', category: 'taxes', amount: '6214.80', dueOn: '2027-01-31' },
    ]);
  });

  it('can wait for an amount that is not known yet', async () => {
    const { sam, call, billId } = await withBill({ amount: undefined });
    await call('update_bill', { billId, amount: '6300.00' });
    expect(await billsOf(call, sam)).toMatchObject([{ amount: '6300.00' }]);
  });

  it('becomes an expense when it is paid', async () => {
    const { sam, call, propertyId, billId } = await withBill();
    const paid = await call('pay_bill', { billId, paidOn: '2026-12-23' });
    expect(await expensesOf(call, sam)).toMatchObject([
      {
        id: paid.expenseId,
        propertyId,
        spentOn: '2026-12-23',
        amount: '6214.80',
        category: 'taxes',
        description: 'Property tax',
      },
    ]);
  });

  it('records what was really paid when that is different', async () => {
    const { sam, call, billId } = await withBill();
    await call('pay_bill', { billId, paidOn: '2026-12-23', amount: '6000.00' });
    expect(await expensesOf(call, sam)).toMatchObject([{ amount: '6000.00' }]);
  });

  it('asks how much it was when no amount is known', async () => {
    const { call, billId } = await withBill({ amount: undefined });
    expect(await errorCode(call('pay_bill', { billId, paidOn: '2026-12-23' }))).toBe('invalid_input');
  });

  it('is paid only once, even when it is clicked twice', async () => {
    const { sam, call, billId } = await withBill();
    const pay = () => errorCode(call('pay_bill', { billId, paidOn: '2026-12-23' }));
    expect((await Promise.all([pay(), pay()])).sort()).toEqual(['conflict', 'no error']);
    expect(await expensesOf(call, sam)).toHaveLength(1);
  });

  it('is open again when its expense is deleted', async () => {
    const { sam, call, billId } = await withBill();
    const { expenseId } = await call('pay_bill', { billId, paidOn: '2026-12-23' });
    expect(await billsOf(call, sam)).toMatchObject([{ expenseId }]);
    await call('delete_expense', { expenseId });
    expect(await billsOf(call, sam)).toMatchObject([{ expenseId: null }]);
  });

  it('cannot be edited after it is paid', async () => {
    const { call, billId } = await withBill();
    await call('pay_bill', { billId, paidOn: '2026-12-23' });
    expect(await errorCode(call('update_bill', { billId, amount: '1.00' }))).toBe('conflict');
  });

  it('keeps the expense when a paid bill is deleted', async () => {
    const { sam, call, billId } = await withBill();
    await call('pay_bill', { billId, paidOn: '2026-12-23' });
    await call('delete_bill', { billId });
    expect(await expensesOf(call, sam)).toHaveLength(1);
  });

  it('lets an agent record a payment but not delete a bill', async () => {
    const { sam, billId } = await withBill();
    const agent = asAgent(sam);
    expect(await agent('delete_bill', { billId })).toMatchObject({ status: 'needs_approval' });
    expect(await agent('pay_bill', { billId, paidOn: '2026-12-23' })).toHaveProperty('expenseId');
  });
});

const openBills = async (call: Caller, sam: TestUser) =>
  (await billsOf(call, sam)).filter((bill: { expenseId: string | null }) => bill.expenseId === null);

describe('a bill that repeats', () => {
  it('puts the next one on the list when it is paid', async () => {
    // #given
    const { sam, call, propertyId, billId } = await withBill({
      title: 'HOA dues',
      category: 'other',
      everyMonths: 1,
    });
    // #when
    await call('pay_bill', { billId, paidOn: '2027-01-30' });
    // #then
    expect(await openBills(call, sam)).toMatchObject([
      {
        propertyId,
        title: 'HOA dues',
        category: 'other',
        amount: '6214.80',
        dueOn: '2027-02-28',
        everyMonths: 1,
      },
    ]);
  });

  it('goes back to the end of the month after a short one', async () => {
    // #given
    const { sam, call, billId } = await withBill({ everyMonths: 1 });
    await call('pay_bill', { billId, paidOn: '2027-01-30' });
    const [february] = await openBills(call, sam);
    // #when
    await call('pay_bill', { billId: february.id, paidOn: '2027-02-28' });
    // #then
    expect(await openBills(call, sam)).toMatchObject([{ dueOn: '2027-03-31' }]);
  });

  it.each([
    [3, '2027-04-30'],
    [6, '2027-07-31'],
    [12, '2028-01-31'],
  ])('can come every %i months', async (everyMonths, dueOn) => {
    // #given
    const { sam, call, billId } = await withBill({ everyMonths });
    // #when
    await call('pay_bill', { billId, paidOn: '2027-01-30' });
    // #then
    expect(await openBills(call, sam)).toMatchObject([{ dueOn }]);
  });

  it('comes once, even when the payment is taken back and made again', async () => {
    // #given
    const { sam, call, billId } = await withBill({ everyMonths: 1 });
    const { expenseId } = await call('pay_bill', { billId, paidOn: '2027-01-30' });
    await call('delete_expense', { expenseId });
    // #when
    await call('pay_bill', { billId, paidOn: '2027-01-31' });
    // #then
    expect(await openBills(call, sam)).toHaveLength(1);
  });

  it('keeps the usual amount when one bill was different', async () => {
    // #given
    const { sam, call, billId } = await withBill({ everyMonths: 1 });
    // #when
    await call('pay_bill', { billId, paidOn: '2027-01-30', amount: '7000.00' });
    // #then
    expect(await openBills(call, sam)).toMatchObject([{ amount: '6214.80' }]);
  });

  it('stops when the owner says so', async () => {
    // #given
    const { sam, call, billId } = await withBill({ everyMonths: 1 });
    await call('update_bill', { billId, everyMonths: null });
    // #when
    await call('pay_bill', { billId, paidOn: '2027-01-30' });
    // #then
    expect(await openBills(call, sam)).toEqual([]);
  });

  it('also comes back when a bank line paid it', async () => {
    // #given
    const { sam, call, billId } = await withBill({ everyMonths: 1 });
    const { clusterId } = sam;
    const lines = [{ postedOn: '2027-01-29', description: 'TRAVIS CO TAX', amount: '-6214.80' }];
    await call('import_bank_lines', { clusterId, lines });
    const { lines: waiting } = await call('list_bank_lines', { clusterId });
    // #when
    await call('settle_bank_lines', {
      clusterId,
      decisions: [{ lineId: waiting[0].id, as: 'bill', billId }],
    });
    // #then
    expect(await openBills(call, sam)).toMatchObject([{ dueOn: '2027-02-28' }]);
  });
});

describe('a bill for every property', () => {
  const umbrella = {
    title: 'Umbrella insurance',
    category: 'insurance',
    dueOn: '2027-03-01',
    amount: '480.00',
  };

  it('belongs to no single one', async () => {
    // #given
    const sam = await createUser();
    const call = asPerson(sam);
    // #when
    await call('create_bill', { clusterId: sam.clusterId, ...umbrella });
    // #then
    expect(await billsOf(call, sam)).toMatchObject([{ propertyId: null, title: 'Umbrella insurance' }]);
  });

  it('becomes a shared expense', async () => {
    // #given
    const sam = await createUser();
    const call = asPerson(sam);
    const { id: billId } = await call('create_bill', { clusterId: sam.clusterId, ...umbrella });
    // #when
    await call('pay_bill', { billId, paidOn: '2027-03-01' });
    // #then
    expect(await expensesOf(call, sam)).toMatchObject([{ propertyId: null, amount: '480.00' }]);
  });

  it('waits in the mailbox when it is due soon', async () => {
    // #given
    const sam = await createUser();
    const call = asPerson(sam);
    await call('create_bill', { clusterId: sam.clusterId, ...umbrella });
    // #when
    const home = await call('get_home', { today: '2027-02-20' });
    // #then
    expect(home.mailbox.bills).toMatchObject([{ title: 'Umbrella insurance', due: '2027-03-01' }]);
  });

  it('needs to say whose it is', async () => {
    const sam = await createUser();
    expect(await errorCode(asPerson(sam)('create_bill', umbrella))).toBe('invalid_input');
  });
});

const LOAN = {
  title: 'Mortgage',
  category: 'mortgage_interest',
  amount: '1900.00',
  dueOn: '2027-01-01',
  everyMonths: 1,
  loan: { rate: '6.625', balance: '241300.00', escrow: '412.00' },
};

describe('a loan payment', () => {
  it('splits itself into interest, principal, and escrow', async () => {
    // #given
    const { sam, call, billId } = await withBill(LOAN);
    // #when
    await call('pay_bill', { billId, paidOn: '2027-01-01' });
    // #then
    const parts = (await expensesOf(call, sam)).map((one: Record<string, string>) => [
      one.name,
      one.category,
      one.amount,
      one.paymentTotal,
    ]);
    expect(parts.sort()).toEqual([
      ['Escrow', 'principal', '412.00', '1900.00'],
      ['Loan principal', 'principal', '155.82', '1900.00'],
      ['Mortgage', 'mortgage_interest', '1332.18', '1900.00'],
    ]);
  });

  it('owes a little less the next month', async () => {
    // #given
    const { sam, call, billId } = await withBill(LOAN);
    // #when
    await call('pay_bill', { billId, paidOn: '2027-01-01' });
    // #then
    expect(await openBills(call, sam)).toMatchObject([
      { dueOn: '2027-02-01', loan: { rate: '6.625', balance: '241144.18', escrow: '412.00' } },
    ]);
  });

  it('puts what was paid on top toward the principal', async () => {
    // #given
    const { sam, call, billId } = await withBill(LOAN);
    // #when
    await call('pay_bill', { billId, paidOn: '2027-01-01', amount: '2900.00' });
    // #then
    expect(await openBills(call, sam)).toMatchObject([{ loan: { balance: '240144.18' } }]);
  });

  it('is over when nothing is owed', async () => {
    // #given
    const { sam, call, billId } = await withBill({ ...LOAN, loan: { rate: '6', balance: '1000.00' } });
    // #when
    await call('pay_bill', { billId, paidOn: '2027-01-01', amount: '1005.00' });
    // #then
    expect(await openBills(call, sam)).toEqual([]);
  });

  it('splits when a bank line paid it, too', async () => {
    // #given
    const { sam, call, billId } = await withBill(LOAN);
    const { clusterId } = sam;
    const lines = [{ postedOn: '2027-01-02', description: 'HILL COUNTRY CU', amount: '-1900.00' }];
    await call('import_bank_lines', { clusterId, lines });
    const { lines: waiting } = await call('list_bank_lines', { clusterId });
    // #when
    await call('settle_bank_lines', {
      clusterId,
      decisions: [{ lineId: waiting[0].id, as: 'bill', billId }],
    });
    // #then
    expect(await expensesOf(call, sam)).toHaveLength(3);
  });

  it('only fits a tax line for interest', async () => {
    const { call, propertyId } = await withBill();
    const wrong = call('create_bill', { propertyId, ...LOAN, category: 'repairs' });
    expect(await errorCode(wrong)).toBe('invalid_input');
  });
});

describe('a bill that pays itself', () => {
  const AUTOPAY = {
    title: 'HOA dues',
    category: 'other',
    amount: '285.00',
    everyMonths: 1,
    paysItself: true,
  };

  async function runHourly(now: string): Promise<void> {
    const { actor: _, ...base } = contextFor({ userId: '', agentName: null, canWrite: false }, new Date(now));
    await payDueBills(base);
  }

  it('is in the books on the day it is due', async () => {
    // #given
    const { sam, call } = await withBill({ ...AUTOPAY, dueOn: '2027-01-05' });
    // #when
    await runHourly('2027-01-05T15:00:00Z');
    // #then
    expect(await expensesOf(call, sam)).toMatchObject([{ spentOn: '2027-01-05', amount: '285.00' }]);
  });

  it('waits until the day has begun everywhere in the US', async () => {
    // #given
    const { sam, call } = await withBill({ ...AUTOPAY, dueOn: '2027-01-05' });
    // #when
    await runHourly('2027-01-05T05:00:00Z');
    // #then
    expect(await expensesOf(call, sam)).toEqual([]);
  });

  it('is not paid twice', async () => {
    // #given
    const { sam, call } = await withBill({ ...AUTOPAY, dueOn: '2027-01-05' });
    await runHourly('2027-01-05T15:00:00Z');
    // #when
    await runHourly('2027-01-05T16:00:00Z');
    // #then
    expect(await expensesOf(call, sam)).toHaveLength(1);
  });

  it('says in the log that nobody did it by hand', async () => {
    // #given
    const { sam, call } = await withBill({ ...AUTOPAY, dueOn: '2027-01-05' });
    // #when
    await runHourly('2027-01-05T15:00:00Z');
    // #then
    const [latest] = await call('list_activity', { clusterId: sam.clusterId });
    expect(latest).toMatchObject({ agent: 'Autopay', operation: 'pay_bill' });
  });

  it('leaves the lights off', async () => {
    // #given
    const { call } = await withBill({ ...AUTOPAY, dueOn: '2027-01-05' });
    // #when
    const home = await call('get_home', { today: '2027-01-02' });
    // #then
    expect(home.homes[0].needs).toEqual([]);
  });

  it('needs an amount', async () => {
    const { call, billId } = await withBill({ amount: undefined });
    expect(await errorCode(call('update_bill', { billId, paysItself: true }))).toBe('invalid_input');
  });

  it('leaves other people’s bills alone when one of them fails', async () => {
    // #given
    const lost = await withBill({ ...AUTOPAY, dueOn: '2027-01-04' });
    await env.DB.prepare('DELETE FROM memberships WHERE cluster_id = ?').bind(lost.sam.clusterId).run();
    const { sam, call } = await withBill({ ...AUTOPAY, dueOn: '2027-01-05' });
    // #when
    await runHourly('2027-01-05T15:00:00Z');
    // #then
    expect(await expensesOf(call, sam)).toHaveLength(1);
  });
});
