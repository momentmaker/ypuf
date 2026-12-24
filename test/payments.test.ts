import { describe, expect, it } from 'vitest';
import type { Expense } from '../src/shared/records.ts';
import { JPEG } from './samples.ts';
import {
  asAgent,
  asPerson,
  createUser,
  errorCode,
  errorMessage,
  propertyInput,
  sendFile,
} from './support.ts';

const MORTGAGE = [
  { name: 'Mortgage interest', category: 'mortgage_interest', amount: '912.40' },
  { name: 'Principal', category: 'principal', amount: '429.70' },
  { name: 'Property tax', category: 'taxes', amount: '380.00' },
  { name: 'Insurance', category: 'insurance', amount: '120.00' },
];

async function setUp() {
  const sam = await createUser();
  const { clusterId } = sam;
  const call = asPerson(sam);
  const { id: propertyId } = await call('create_property', propertyInput(clusterId));
  const pay = (fields: Record<string, unknown> = {}) =>
    call('create_payment', {
      clusterId,
      propertyId,
      spentOn: '2026-06-01',
      vendor: 'First Bank',
      amount: '1842.10',
      parts: MORTGAGE,
      ...fields,
    });
  const spend = (fields: Record<string, unknown> = {}) =>
    call('create_expense', {
      clusterId,
      propertyId,
      spentOn: '2026-06-01',
      amount: '300.00',
      category: 'repairs',
      vendor: 'Home Depot',
      ...fields,
    });
  const expenses = async (filter: Record<string, unknown> = {}): Promise<Expense[]> =>
    (await call('list_expenses', { clusterId, ...filter })).expenses;
  const attach = async (expenseId: string) => {
    const link = await call('create_upload', { clusterId, kind: 'receipt', name: 'r.jpg', expenseId });
    return sendFile(link.uploadUrl, JPEG);
  };
  return { sam, clusterId, call, propertyId, pay, spend, expenses, attach };
}

const amounts = (expenses: Expense[]) => expenses.map(({ amount }) => amount);

describe('one payment with several parts', () => {
  it('puts each part on its own tax line, together and in order', async () => {
    // #given
    const { pay, spend, expenses } = await setUp();
    await spend({ amount: '1.00' });

    // #when
    await pay();
    await spend({ amount: '2.00' });

    // #then
    expect((await expenses()).map(({ category }) => category)).toEqual([
      'repairs',
      'mortgage_interest',
      'principal',
      'taxes',
      'insurance',
      'repairs',
    ]);
  });

  it('says on each part what the whole payment was', async () => {
    // #given
    const { pay, expenses } = await setUp();

    // #when
    await pay();

    // #then
    expect((await expenses()).map(({ paymentTotal }) => paymentTotal)).toEqual(Array(4).fill('1842.10'));
  });

  it('can be listed on its own', async () => {
    // #given
    const { pay, spend, expenses } = await setUp();
    await spend();
    const { paymentId } = await pay();

    // #when
    const parts = await expenses({ paymentId });

    // #then
    expect(amounts(parts)).toEqual(MORTGAGE.map(({ amount }) => amount));
  });

  it('records principal without ever deducting it', async () => {
    // #given
    const { call, clusterId, pay } = await setUp();
    await pay();

    // #when
    const { properties } = await call('summarize_expenses', { clusterId, year: 2026 });

    // #then
    expect(properties[0]).toMatchObject({
      deductibleTotal: '1412.40',
      principalTotal: '429.70',
      improvementTotal: '0.00',
    });
  });

  it('refuses parts that don’t add up, and says by how much', async () => {
    // #given
    const { pay } = await setUp();

    // #when
    const problem = await errorMessage(pay({ amount: '1842.00' }));

    // #then
    expect(problem).toBe('The parts add up to $1,842.10, but the payment was $1,842.00.');
  });

  it('can be shared between two properties', async () => {
    // #given
    const { call, clusterId, pay, expenses } = await setUp();
    const { id: other } = await call('create_property', propertyInput(clusterId, { street: '2 Other St' }));
    const parts = [
      { category: 'insurance', amount: '700.00' },
      { category: 'insurance', amount: '500.00', propertyId: other },
    ];

    // #when
    await pay({ amount: '1200.00', parts });

    // #then
    expect(amounts(await expenses({ propertyId: other }))).toEqual(['500.00']);
  });

  it('refuses a property from another cluster', async () => {
    // #given
    const { pay } = await setUp();
    const stranger = await setUp();
    const parts = [
      { category: 'insurance', amount: '700.00' },
      { category: 'insurance', amount: '500.00', propertyId: stranger.propertyId },
    ];

    // #then
    expect(await errorCode(pay({ amount: '1200.00', parts }))).toBe('not_found');
  });

  it('counts one receipt for every part', async () => {
    // #given
    const { call, clusterId, pay, expenses, attach } = await setUp();
    const { expenseIds } = await pay();

    // #when
    await attach(expenseIds[2]);

    // #then
    const files = await call('list_files', { clusterId, expenseId: expenseIds[0] });
    expect((await expenses()).map(({ fileCount }) => fileCount)).toEqual([1, 1, 1, 1]);
    expect(files).toMatchObject([{ belongsTo: '$1,842.10, First Bank, 4 parts' }]);
  });

  it('moves the date of the whole payment', async () => {
    // #given
    const { call, pay, expenses } = await setUp();
    const { expenseIds } = await pay();

    // #when
    await call('update_expense', { expenseId: expenseIds[1], spentOn: '2026-06-03', amount: '430.00' });

    // #then
    expect((await expenses()).map(({ spentOn, amount }) => [spentOn, amount])).toEqual([
      ['2026-06-03', '912.40'],
      ['2026-06-03', '430.00'],
      ['2026-06-03', '380.00'],
      ['2026-06-03', '120.00'],
    ]);
  });

  it('is deleted as a whole, after saying so', async () => {
    // #given
    const { sam, pay, call, expenses, attach } = await setUp();
    const { expenseIds } = await pay();
    await attach(expenseIds[0]);

    // #when
    const parked = await asAgent(sam)('delete_expense', { expenseId: expenseIds[1] });
    await call('delete_expense', { expenseId: expenseIds[1] });

    // #then
    expect(parked.summary).toBe('Delete payment $1,842.10, First Bank, 4 parts, with 1 file');
    expect(await expenses()).toEqual([]);
  });

  it('keeps the receipt when the property of one part is deleted', async () => {
    // #given
    const { call, clusterId, pay, expenses, attach } = await setUp();
    const { id: other } = await call('create_property', propertyInput(clusterId, { street: '2 Other St' }));
    const { expenseIds } = await pay({
      amount: '1200.00',
      parts: [
        { category: 'insurance', amount: '700.00', propertyId: other },
        { category: 'insurance', amount: '500.00' },
      ],
    });
    await attach(expenseIds[0]);

    // #when
    await call('delete_property', { propertyId: other });

    // #then
    expect(await expenses()).toMatchObject([{ amount: '500.00', fileCount: 1 }]);
  });
});

describe('splitting an expense', () => {
  const HALVES = [
    { category: 'repairs', amount: '180.00', name: 'Faucet' },
    { category: 'supplies', amount: '120.00' },
  ];

  it('keeps its receipt, day, and vendor', async () => {
    // #given
    const { call, spend, expenses, attach } = await setUp();
    const { id: expenseId } = await spend();
    await attach(expenseId);

    // #when
    await call('split_expense', { expenseId, parts: HALVES });

    // #then
    const same = { spentOn: '2026-06-01', vendor: 'Home Depot', fileCount: 1, paymentTotal: '300.00' };
    expect(await expenses()).toMatchObject([
      { id: expenseId, amount: '180.00', name: 'Faucet', ...same },
      { amount: '120.00', name: null, ...same },
    ]);
  });

  it('keeps the property unless a part says otherwise', async () => {
    // #given
    const { call, spend, expenses, propertyId } = await setUp();
    const { id: expenseId } = await spend();

    // #when
    await call('split_expense', { expenseId, parts: [HALVES[0], { ...HALVES[1], propertyId: null }] });

    // #then
    expect((await expenses()).map((expense) => expense.propertyId)).toEqual([propertyId, null]);
  });

  it('can be split again, from any part, without losing the receipt', async () => {
    // #given
    const { call, pay, expenses, attach } = await setUp();
    const { expenseIds } = await pay();
    await attach(expenseIds[3]);
    const parts = [
      { category: 'mortgage_interest', amount: '1000.00' },
      { category: 'principal', amount: '842.10' },
    ];

    // #when
    await call('split_expense', { expenseId: expenseIds[2], parts });

    // #then
    expect((await expenses()).map(({ amount, fileCount }) => [amount, fileCount])).toEqual([
      ['1000.00', 1],
      ['842.10', 1],
    ]);
  });

  it('can go back to being one expense', async () => {
    // #given
    const { call, pay, expenses, attach } = await setUp();
    const { expenseIds } = await pay();
    await attach(expenseIds[3]);

    // #when
    await call('split_expense', {
      expenseId: expenseIds[0],
      parts: [{ category: 'mortgage_interest', amount: '1842.10' }],
    });

    // #then
    expect(await expenses()).toMatchObject([
      { amount: '1842.10', paymentId: null, paymentTotal: null, fileCount: 1, name: null },
    ]);
  });

  it('stays the payment of its bill', async () => {
    // #given
    const { call, clusterId, propertyId } = await setUp();
    const bill = { propertyId, title: 'Mortgage', category: 'mortgage_interest', dueOn: '2026-07-01' };
    const { id: billId } = await call('create_bill', { ...bill, amount: '300.00' });
    const { expenseId } = await call('pay_bill', { billId, paidOn: '2026-07-01' });

    // #when
    await call('split_expense', { expenseId, parts: HALVES });

    // #then
    expect(await call('list_bills', { clusterId })).toMatchObject([{ id: billId, expenseId }]);
  });

  it('refuses parts that don’t add up to what was paid', async () => {
    // #given
    const { call, spend } = await setUp();
    const { id: expenseId } = await spend({ amount: '310.00' });

    // #then
    expect(await errorCode(call('split_expense', { expenseId, parts: HALVES }))).toBe('invalid_input');
  });

  it('can correct the total along the way', async () => {
    // #given
    const { call, spend, expenses } = await setUp();
    const { id: expenseId } = await spend({ amount: '310.00' });

    // #when
    await call('split_expense', { expenseId, amount: '300.00', parts: HALVES });

    // #then
    expect(amounts(await expenses())).toEqual(['180.00', '120.00']);
  });
});
