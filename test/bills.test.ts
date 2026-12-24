import { describe, expect, it } from 'vitest';
import {
  asAgent,
  asPerson,
  type Caller,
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
