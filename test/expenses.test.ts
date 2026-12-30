import { describe, expect, it } from 'vitest';
import { JPEG } from './samples.ts';
import { asPerson, createUser, errorCode, propertyInput, sendFile } from './support.ts';

async function setUp() {
  const sam = await createUser();
  const call = asPerson(sam);
  const property = await call('create_property', propertyInput(sam.clusterId));
  const spend = (overrides: Record<string, unknown> = {}) =>
    call('create_expense', {
      clusterId: sam.clusterId,
      propertyId: property.id,
      spentOn: '2026-06-15',
      amount: '100.00',
      category: 'repairs',
      ...overrides,
    });
  return { sam, call, property, spend };
}

describe('expenses', () => {
  it('keeps exact cents', async () => {
    const { call, sam, spend } = await setUp();
    await spend({ amount: '0.10' });
    await spend({ amount: '0.20' });
    const { total } = await call('list_expenses', { clusterId: sam.clusterId });
    expect(total).toBe('0.30');
  });

  it.each(['12.345', '1,200.00', '$5', 'abc', '', '0', '0.00', '-0'])(
    'refuses %j as an amount',
    async (amount) => {
      const { spend } = await setUp();
      expect(await errorCode(spend({ amount }))).toBe('invalid_input');
    },
  );

  it('finds one by its id, however far down the list it is', async () => {
    const { call, sam, spend } = await setUp();
    const { id: expenseId } = await spend({ amount: '80.00' });
    await spend({ amount: '30.00' });
    const { expenses } = await call('list_expenses', { clusterId: sam.clusterId, expenseId });
    expect(expenses).toMatchObject([{ id: expenseId, amount: '80.00' }]);
  });

  it('accepts a refund as a negative amount', async () => {
    const { call, sam, spend } = await setUp();
    await spend({ amount: '80.00' });
    await spend({ amount: '-30.5' });
    const { total } = await call('list_expenses', { clusterId: sam.clusterId });
    expect(total).toBe('49.50');
  });

  it.each(['2026-02-30', '06/15/2026', '2026-6-1'])('refuses %j as a date', async (spentOn) => {
    const { spend } = await setUp();
    expect(await errorCode(spend({ spentOn }))).toBe('invalid_input');
  });

  it("refuses a property from another person's cluster", async () => {
    const { spend } = await setUp();
    const ana = await createUser('Ana');
    const foreign = await asPerson(ana)('create_property', propertyInput(ana.clusterId));
    expect(await errorCode(spend({ propertyId: foreign.id }))).toBe('not_found');
  });

  it("refuses moving an expense to a property in another person's cluster", async () => {
    const { call, spend } = await setUp();
    const ana = await createUser('Ana');
    const foreign = await asPerson(ana)('create_property', propertyInput(ana.clusterId));
    const expense = await spend();
    const attempt = call('update_expense', { expenseId: expense.id, propertyId: foreign.id });
    expect(await errorCode(attempt)).toBe('not_found');
  });

  it('filters by property, year, and category, newest first', async () => {
    const { call, sam, property, spend } = await setUp();
    await spend({ spentOn: '2025-12-31' });
    await spend({ spentOn: '2026-01-01', vendor: 'First' });
    await spend({ spentOn: '2026-12-31', vendor: 'Last' });
    await spend({ category: 'insurance' });
    await spend({ propertyId: undefined });
    const { expenses, count, total } = await call('list_expenses', {
      clusterId: sam.clusterId,
      propertyId: property.id,
      year: 2026,
      category: 'repairs',
    });
    expect(expenses.map((e: { vendor: string }) => e.vendor)).toEqual(['Last', 'First']);
    expect({ count, total }).toEqual({ count: 2, total: '200.00' });
  });

  it('lists what adds up to the amount to deduct', async () => {
    const { call, sam, spend } = await setUp();
    await spend();
    await spend({ category: 'insurance', amount: '40.00' });
    await spend({ category: 'improvement', amount: '9000.00' });
    const { clusterId } = sam;
    const { count, total } = await call('list_expenses', { clusterId, category: 'deductible' });
    const { properties } = await call('summarize_expenses', { clusterId, year: 2026 });
    expect({ count, total }).toEqual({ count: 2, total: properties[0].deductibleTotal });
  });

  it('finds whole loan payments, which are on two lines of the form', async () => {
    // #given
    const { spend, call, sam } = await setUp();
    await spend({ category: 'mortgage_interest', amount: '700.00' });
    await spend({ category: 'principal', amount: '300.00' });
    await spend({ category: 'taxes', amount: '40.00' });
    // #when
    const { count, total } = await call('list_expenses', { clusterId: sam.clusterId, category: 'loans' });
    // #then
    expect([count, total]).toEqual([2, '1000.00']);
  });

  it('can show only the shared costs that are not assigned to a property', async () => {
    const { call, sam, spend } = await setUp();
    await spend({ vendor: 'At the house' });
    await spend({ propertyId: undefined, vendor: 'Shared' });
    const { expenses, total } = await call('list_expenses', { clusterId: sam.clusterId, propertyId: null });
    expect(expenses.map((e: { vendor: string }) => e.vendor)).toEqual(['Shared']);
    expect(total).toBe('100.00');
  });

  it('can show only what has no receipt, or one vendor however it was typed', async () => {
    // #given
    const { call, sam, spend } = await setUp();
    const { clusterId } = sam;
    await spend({ vendor: 'Miguel Ortiz' });
    await spend({ vendor: 'miguel ortiz' });
    const { id: expenseId } = await spend({ vendor: 'Home Depot' });
    const link = await call('create_upload', { clusterId, kind: 'receipt', name: 'r.jpg', expenseId });
    await sendFile(link.uploadUrl, JPEG);

    // #when
    const without = await call('list_expenses', { clusterId, hasReceipt: false });
    const withOne = await call('list_expenses', { clusterId, hasReceipt: true });
    const miguel = await call('list_expenses', { clusterId, vendor: 'MIGUEL ORTIZ' });

    // #then
    expect([without.count, withOne.count, miguel.count]).toEqual([2, 1, 2]);
  });

  it('reports the full total when only one page is shown', async () => {
    const { call, sam, spend } = await setUp();
    for (let i = 0; i < 3; i++) await spend();
    const page = await call('list_expenses', { clusterId: sam.clusterId, limit: 2 });
    expect(page.expenses).toHaveLength(2);
    expect({ count: page.count, total: page.total }).toEqual({ count: 3, total: '300.00' });
  });
});

describe('yearly summary', () => {
  it('adds up each property by Schedule E line', async () => {
    const { call, sam, property, spend } = await setUp();
    await spend({ amount: '100.00' });
    await spend({ amount: '50.25' });
    await spend({ amount: '-20.00' });
    await spend({ amount: '1200.00', category: 'insurance' });
    await spend({ amount: '75.00', spentOn: '2025-06-15' });
    const summary = await call('summarize_expenses', { clusterId: sam.clusterId, year: 2026 });
    expect(summary.properties).toEqual([
      {
        propertyId: property.id,
        property: '100 Test Creek Dr, Round Rock',
        lines: [
          { category: 'insurance', label: 'Insurance', scheduleELine: '9', total: '1200.00' },
          { category: 'repairs', label: 'Repairs', scheduleELine: '14', total: '130.25' },
        ],
        names: [
          {
            nameId: null,
            category: 'insurance',
            label: 'Insurance',
            categories: ['insurance'],
            total: '1200.00',
          },
          { nameId: null, category: 'repairs', label: 'Repairs', categories: ['repairs'], total: '130.25' },
        ],
        deductibleTotal: '1330.25',
        improvementTotal: '0.00',
        principalTotal: '0.00',
      },
    ]);
  });

  it('keeps improvements out of the deductible total', async () => {
    const { call, sam, spend } = await setUp();
    await spend({ amount: '9000.00', category: 'improvement' });
    await spend({ amount: '100.00' });
    const { properties } = await call('summarize_expenses', { clusterId: sam.clusterId, year: 2026 });
    expect(properties[0]).toMatchObject({ deductibleTotal: '100.00', improvementTotal: '9000.00' });
  });

  it('lists costs that have no property yet', async () => {
    const { call, sam, spend } = await setUp();
    await spend({ propertyId: undefined, amount: '40.00' });
    const { properties } = await call('summarize_expenses', { clusterId: sam.clusterId, year: 2026 });
    expect(properties).toMatchObject([
      { propertyId: null, property: 'Not assigned', deductibleTotal: '40.00' },
    ]);
  });
});
