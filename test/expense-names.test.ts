import { describe, expect, it } from 'vitest';
import type { Expense, ExpenseName, NameTotal } from '../src/shared/records.ts';
import { asAgent, asPerson, createUser, errorCode, errorMessage, propertyInput } from './support.ts';

async function setUp() {
  const sam = await createUser();
  const { clusterId } = sam;
  const call = asPerson(sam);
  const { id: propertyId } = await call('create_property', propertyInput(clusterId));
  const spend = (fields: Record<string, unknown> = {}) =>
    call('create_expense', { clusterId, propertyId, spentOn: '2026-06-15', amount: '100.00', ...fields });
  const names = (): Promise<ExpenseName[]> => call('list_expense_names', { clusterId });
  const nameCalled = async (name: string) => {
    const found = (await names()).find((one) => one.name === name);
    if (!found) throw new Error(`There is no name ${name}`);
    return found;
  };
  const expenses = async (filter: Record<string, unknown> = {}): Promise<Expense[]> =>
    (await call('list_expenses', { clusterId, ...filter })).expenses;
  return { sam, clusterId, call, propertyId, spend, names, nameCalled, expenses };
}

const POOL = { name: 'Pool guy', category: 'cleaning_maintenance' };

describe('the owner’s own names', () => {
  it('remembers a new name with its tax line', async () => {
    // #given
    const { spend, names } = await setUp();

    // #when
    await spend(POOL);

    // #then
    expect(await names()).toMatchObject([{ ...POOL, count: 1, total: '100.00', elsewhere: 0 }]);
  });

  it('knows the tax line the next time, however the name is capitalized', async () => {
    // #given
    const { spend, expenses } = await setUp();
    await spend(POOL);

    // #when
    await spend({ name: 'pool GUY' });

    // #then
    expect((await expenses()).map(({ name, category }) => [name, category])).toEqual([
      ['Pool guy', 'cleaning_maintenance'],
      ['Pool guy', 'cleaning_maintenance'],
    ]);
  });

  it('asks for a tax line when the name is new', async () => {
    // #given
    const { spend } = await setUp();

    // #when
    const problem = await errorMessage(spend({ name: 'Pool guy' }));

    // #then
    expect(problem).toBe('“Pool guy” is a new name. Give its category too, and ypuf remembers it.');
  });

  it('lets one expense differ from its name’s usual line', async () => {
    // #given
    const { spend, nameCalled } = await setUp();
    await spend(POOL);

    // #when
    await spend({ ...POOL, category: 'repairs' });

    // #then
    expect(await nameCalled('Pool guy')).toMatchObject({ category: 'cleaning_maintenance', elsewhere: 1 });
  });

  it('can be put on an expense later, and taken off', async () => {
    // #given
    const { call, spend, expenses } = await setUp();
    const { id: expenseId } = await spend({ category: 'repairs' });

    // #when
    await call('update_expense', { expenseId, name: 'Handyman' });
    const named = await expenses();
    await call('update_expense', { expenseId, name: null });
    const plain = await expenses();

    // #then
    expect([named[0]?.name, plain[0]?.name]).toEqual(['Handyman', null]);
  });

  it('never reaches into another cluster', async () => {
    // #given
    const { spend, nameCalled } = await setUp();
    await spend(POOL);
    const { id: nameId } = await nameCalled('Pool guy');
    const other = await setUp();

    // #when
    const code = await errorCode(other.call('update_expense_name', { nameId, name: 'Mine' }));
    await other.spend({ ...POOL, category: 'utilities' });

    // #then
    expect([code, (await other.nameCalled('Pool guy')).category]).toEqual(['not_found', 'utilities']);
  });

  it('comes along when an agent’s drafts are added', async () => {
    // #given
    const { sam, clusterId, call, nameCalled } = await setUp();
    const row = { spentOn: '2026-05-01', amount: '60.00' };
    await asAgent(sam)('draft_records', {
      clusterId,
      expenses: [
        { source: 'row 2', ...row, ...POOL },
        { source: 'row 3', ...row, amount: '61.00', ...POOL },
      ],
    });
    const drafts = await call('list_drafts', { clusterId });

    // #when
    await call('decide_drafts', { clusterId, add: drafts.expenses.map((draft: Expense) => draft.id) });

    // #then
    expect([drafts.expenses[0].name, (await nameCalled('Pool guy')).count]).toEqual(['Pool guy', 2]);
  });

  it('goes on the expense when a bill with that title is paid', async () => {
    // #given
    const { call, propertyId, spend, expenses } = await setUp();
    await spend({ name: 'HOA dues', category: 'other' });
    const bill = { propertyId, title: 'HOA dues', category: 'other', amount: '185.00', dueOn: '2026-07-01' };
    const { id: billId } = await call('create_bill', bill);

    // #when
    await call('pay_bill', { billId, paidOn: '2026-07-01' });

    // #then
    expect((await expenses())[0]).toMatchObject({ name: 'HOA dues', amount: '185.00' });
  });
});

describe('changing a name', () => {
  it('shows a new name on past expenses', async () => {
    // #given
    const { call, spend, nameCalled, expenses } = await setUp();
    await spend(POOL);
    const { id: nameId } = await nameCalled('Pool guy');

    // #when
    await call('update_expense_name', { nameId, name: 'Pool service' });

    // #then
    expect((await expenses()).map(({ name }) => name)).toEqual(['Pool service']);
  });

  it('leaves past expenses on their tax line unless asked', async () => {
    // #given
    const { call, spend, nameCalled, expenses } = await setUp();
    await spend(POOL);
    const { id: nameId } = await nameCalled('Pool guy');

    // #when
    await call('update_expense_name', { nameId, category: 'repairs' });

    // #then
    expect((await expenses()).map(({ category }) => category)).toEqual(['cleaning_maintenance']);
  });

  it('moves past expenses from a day on, except those that were on another line', async () => {
    // #given
    const { call, spend, nameCalled, expenses } = await setUp();
    await spend({ ...POOL, spentOn: '2025-12-30' });
    await spend(POOL);
    await spend({ ...POOL, category: 'supplies', spentOn: '2026-08-01' });
    const { id: nameId } = await nameCalled('Pool guy');

    // #when
    const { moved } = await call('update_expense_name', {
      nameId,
      category: 'repairs',
      moveExpensesSince: '2026-01-01',
    });

    // #then
    const categories = (await expenses()).map(({ category }) => category);
    expect({ moved, categories }).toEqual({
      moved: 1,
      categories: ['supplies', 'repairs', 'cleaning_maintenance'],
    });
  });

  it('refuses a name that is already used', async () => {
    // #given
    const { call, spend, nameCalled } = await setUp();
    await spend(POOL);
    await spend({ name: 'Pool', category: 'supplies' });
    const { id: nameId } = await nameCalled('Pool');

    // #when
    const code = await errorCode(call('update_expense_name', { nameId, name: 'POOL GUY' }));

    // #then
    expect(code).toBe('conflict');
  });

  it('puts two names together', async () => {
    // #given
    const { call, spend, names, nameCalled } = await setUp();
    await spend(POOL);
    await spend({ name: 'Pool', category: 'supplies' });
    const [from, to] = [await nameCalled('Pool'), await nameCalled('Pool guy')];

    // #when
    await call('delete_expense_name', { nameId: from.id, moveToNameId: to.id });

    // #then
    expect(await names()).toMatchObject([{ name: 'Pool guy', count: 2, elsewhere: 1 }]);
  });

  it('keeps the expenses when a name is removed', async () => {
    // #given
    const { call, spend, nameCalled, expenses } = await setUp();
    await spend(POOL);

    // #when
    await call('delete_expense_name', { nameId: (await nameCalled('Pool guy')).id });

    // #then
    expect(await expenses()).toMatchObject([{ name: null, category: 'cleaning_maintenance' }]);
  });
});

describe('two ways to add up a year', () => {
  async function year() {
    const { call, clusterId, spend, nameCalled, expenses } = await setUp();
    await spend(POOL);
    await spend({ ...POOL, category: 'repairs', amount: '40.00' });
    await spend({ category: 'repairs', amount: '25.00' });
    const { properties } = await call('summarize_expenses', { clusterId, year: 2026 });
    return { summary: properties[0], nameCalled, expenses };
  }

  it('adds up the same expenses by name and by tax line', async () => {
    // #when
    const { summary } = await year();

    // #then
    const byName = summary.names.map(({ label, categories, total }: NameTotal) => [label, categories, total]);
    expect(byName).toEqual([
      ['Pool guy', ['cleaning_maintenance', 'repairs'], '140.00'],
      ['Repairs', ['repairs'], '25.00'],
    ]);
    expect(summary.lines.map(({ total }: { total: string }) => total)).toEqual(['100.00', '65.00']);
  });

  it('opens each way to the rows behind it', async () => {
    // #given
    const { nameCalled, expenses } = await year();
    const { id: nameId } = await nameCalled('Pool guy');

    // #when
    const named = await expenses({ nameId });
    const plain = await expenses({ nameId: null, category: 'repairs' });

    // #then
    expect([named.map(({ amount }) => amount), plain.map(({ amount }) => amount)]).toEqual([
      ['40.00', '100.00'],
      ['25.00'],
    ]);
  });
});
