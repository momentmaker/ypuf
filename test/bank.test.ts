import { describe, expect, it } from 'vitest';
import type { BankLineList, Expense } from '../src/shared/records.ts';
import { asPerson, createUser, errorCode, leaseInput, propertyInput } from './support.ts';

const RENT = { postedOn: '2026-12-02', description: 'ZELLE FROM DANA RUIZ REF 88213', amount: '1850.00' };
const PLUMBER = { postedOn: '2026-12-05', description: 'CHECKCARD ACE PLUMBING AUSTIN', amount: '-180.00' };
const COFFEE = { postedOn: '2026-12-06', description: 'COFFEE SHOP', amount: '-6.10' };

async function setUp(lines: Record<string, unknown>[] = []) {
  const sam = await createUser();
  const call = asPerson(sam);
  const { clusterId } = sam;
  const { id: propertyId } = await call('create_property', propertyInput(clusterId));
  const { id: leaseId } = await call('create_lease', leaseInput(propertyId, { countFrom: '2026-12-01' }));
  if (lines.length > 0) await call('import_bank_lines', { clusterId, lines });
  const list = (status = 'open'): Promise<BankLineList> =>
    call('list_bank_lines', { clusterId, status, today: '2026-12-24' });
  const lineIds = (await list()).lines.map(({ id }) => id);
  const settle = (...decisions: Record<string, unknown>[]) =>
    call('settle_bank_lines', { clusterId, decisions });
  return { call, clusterId, propertyId, leaseId, list, lineIds, settle };
}

describe('bank lines', () => {
  it('skips what is already there when a statement is sent again', async () => {
    const { call, clusterId } = await setUp([RENT, COFFEE]);
    const again = await call('import_bank_lines', { clusterId, lines: [RENT, COFFEE, PLUMBER] });
    expect(again).toEqual({ added: 1, alreadyHere: 2 });
  });

  it('keeps both of two equal payments on one day', async () => {
    const { lineIds } = await setUp([COFFEE, COFFEE]);
    expect(lineIds).toHaveLength(2);
  });

  it('knows a tenant by the name on the payment', async () => {
    const { list, leaseId } = await setUp([RENT]);
    expect((await list()).lines[0]).toMatchObject({
      status: 'open',
      suggestion: { as: 'rent', leaseId, isSure: true },
    });
  });

  it('takes rent for the renewal once nothing more comes due on the lease before it', async () => {
    // #given
    const { call, clusterId, leaseId } = await setUp();
    const { id: nextId } = await call('renew_lease', { leaseId, startsOn: '2027-02-01', endsOn: null });
    await call('import_bank_lines', { clusterId, lines: [RENT] });
    const suggestedOn = async (today: string) => {
      const { lines }: BankLineList = await call('list_bank_lines', { clusterId, status: 'open', today });
      return (lines[0]?.suggestion as { leaseId?: string } | null)?.leaseId;
    };
    // #when
    await call('record_payment', { leaseId, paidOn: '2026-12-01', amount: '3700.00' });
    // #then
    expect([await suggestedOn('2026-12-24'), await suggestedOn('2027-01-31')]).toEqual([leaseId, nextId]);
  });

  it('records rent on the lease', async () => {
    // #given
    const { call, settle, lineIds, leaseId, list } = await setUp([RENT]);
    // #when
    await settle({ lineId: lineIds[0], as: 'rent', leaseId });
    // #then
    const lease = await call('get_lease', { leaseId, today: '2026-12-24' });
    expect(lease).toMatchObject({ balance: '0.00', entries: [{ kind: 'payment', on: '2026-12-02' }] });
    expect((await list('all')).lines[0]).toMatchObject({
      status: 'booked',
      record: 'Rent from Dana Ruiz',
    });
  });

  it('pays a bill once', async () => {
    // #given
    const { call, clusterId, propertyId, settle, lineIds, list } = await setUp([PLUMBER]);
    const bill = { propertyId, title: 'Water heater', category: 'repairs', amount: '180.00' };
    const { id: billId } = await call('create_bill', { ...bill, dueOn: '2026-12-10' });
    expect((await list()).lines[0]?.suggestion).toEqual({ as: 'bill', billId, isSure: true });
    // #when
    await settle({ lineId: lineIds[0], as: 'bill', billId });
    // #then
    const { expenses } = await call('list_expenses', { clusterId });
    expect(expenses).toMatchObject([
      { amount: '180.00', spentOn: '2026-12-05', description: 'Water heater' },
    ]);
    expect(await call('list_bills', { clusterId })).toMatchObject([{ expenseId: expenses[0].id }]);
  });

  it('ties a payment to the expense that is already in the books', async () => {
    const { call, clusterId, settle, lineIds, list } = await setUp([PLUMBER]);
    const spent = { spentOn: '2026-12-04', amount: '180.00', category: 'repairs' };
    const { id: expenseId } = await call('create_expense', { clusterId, ...spent });
    expect((await list()).lines[0]?.suggestion).toEqual({ as: 'booked', expenseId, isSure: true });
    await settle({ lineId: lineIds[0], as: 'booked', expenseId });
    expect((await call('list_expenses', { clusterId })).count).toBe(1);
  });

  it('ties a payment to a split one that is already in the books, as a whole', async () => {
    // #given
    const { call, clusterId, propertyId, list, lineIds, settle } = await setUp([PLUMBER]);
    const { expenseIds } = await call('create_payment', {
      clusterId,
      propertyId,
      spentOn: '2026-12-04',
      amount: '180.00',
      parts: [
        { amount: '150.00', category: 'repairs' },
        { amount: '30.00', category: 'supplies' },
      ],
    });
    // #when
    const { suggestion } = (await list()).lines[0] ?? {};
    await settle({ lineId: lineIds[0], as: 'booked', expenseId: expenseIds[0] });
    // #then
    expect(suggestion).toEqual({ as: 'booked', expenseId: expenseIds[0], isSure: true });
    expect((await list('all')).lines[0]?.record).toContain('$180.00');
  });

  it('splits a payment that covers several things', async () => {
    // #given
    const loan = { postedOn: '2026-12-01', description: 'LONE STAR HOME LOANS', amount: '-1500.00' };
    const { call, clusterId, propertyId, lineIds, settle, list } = await setUp([loan]);
    const parts = [
      { amount: '900.00', category: 'mortgage_interest', name: 'Mortgage' },
      { amount: '250.00', category: 'principal' },
      { amount: '350.00', category: 'taxes' },
    ];
    // #when
    await settle({ lineId: lineIds[0], as: 'payment', propertyId, vendor: 'Lone Star Home Loans', parts });
    // #then
    const { expenses } = await call('list_expenses', { clusterId });
    expect(expenses.map((one: Expense) => [one.amount, one.category, one.name, one.paymentTotal])).toEqual([
      ['900.00', 'mortgage_interest', 'Mortgage', '1500.00'],
      ['250.00', 'principal', null, '1500.00'],
      ['350.00', 'taxes', null, '1500.00'],
    ]);
    expect((await list('all')).lines[0]?.status).toBe('booked');
  });

  it('doesn’t take parts that add up to something else', async () => {
    const { propertyId, lineIds, settle } = await setUp([PLUMBER]);
    const parts = [
      { amount: '100.00', category: 'repairs' },
      { amount: '50.00', category: 'supplies' },
    ];
    const attempt = settle({ lineId: lineIds[0], as: 'payment', propertyId, parts });
    expect(await errorCode(attempt)).toBe('invalid_input');
  });

  it('doesn’t suggest one tax line for a payment that was split last time', async () => {
    // #given
    const { call, clusterId, propertyId, lineIds, settle, list } = await setUp([PLUMBER]);
    const parts = [
      { amount: '100.00', category: 'repairs' },
      { amount: '80.00', category: 'supplies' },
    ];
    await settle({ lineId: lineIds[0], as: 'payment', propertyId, parts });
    // #when
    const next = { ...PLUMBER, postedOn: '2027-02-01' };
    await call('import_bank_lines', { clusterId, lines: [next] });
    // #then
    expect((await list()).lines[0]?.suggestion).toBeNull();
  });

  it('takes the owner’s own name, which already knows its tax line', async () => {
    // #given
    const { call, clusterId, propertyId, lineIds, settle, list } = await setUp([PLUMBER]);
    await call('create_expense_name', { clusterId, name: 'Plumber', category: 'repairs' });
    // #when
    await settle({ lineId: lineIds[0], as: 'expense', propertyId, name: 'plumber' });
    await call('import_bank_lines', { clusterId, lines: [{ ...PLUMBER, postedOn: '2027-02-01' }] });
    // #then
    expect((await list()).lines[0]?.suggestion).toMatchObject({ name: 'Plumber', category: 'repairs' });
  });

  it('remembers what a seller was for', async () => {
    // #given
    const { settle, lineIds, propertyId, list, call, clusterId } = await setUp([PLUMBER]);
    const as = { as: 'expense', propertyId, category: 'repairs', name: null, vendor: 'Ace Plumbing' };
    await settle({ lineId: lineIds[0], ...as });
    // #when
    const next = { ...PLUMBER, postedOn: '2027-02-01', amount: '-95.00' };
    await call('import_bank_lines', { clusterId, lines: [next] });
    // #then
    expect((await list()).lines[0]?.suggestion).toEqual({ ...as, isSure: false });
  });

  it('saves nothing when one of the lines was already handled', async () => {
    // #given
    const { call, settle, lineIds, leaseId, list } = await setUp([RENT, COFFEE]);
    const [coffee, rent] = lineIds;
    await settle({ lineId: coffee, as: 'ignore' });
    // #when
    const attempt = settle({ lineId: rent, as: 'rent', leaseId }, { lineId: coffee, as: 'ignore' });
    // #then
    expect(await errorCode(attempt)).toBe('conflict');
    expect((await call('get_lease', { leaseId })).entries).toEqual([]);
    expect((await list()).open).toBe(1);
  });

  it('opens a line again when its record is deleted', async () => {
    const { call, settle, lineIds, leaseId, list } = await setUp([RENT]);
    const { settled } = await settle({ lineId: lineIds[0], as: 'rent', leaseId });
    await call('delete_rent_entry', { entryId: settled[0].rentEntryId });
    expect((await list()).open).toBe(1);
  });

  it('opens an ignored line again', async () => {
    const { call, clusterId, settle, lineIds, list } = await setUp([COFFEE]);
    await settle({ lineId: lineIds[0], as: 'ignore' });
    await call('reopen_bank_lines', { clusterId, lineIds });
    expect((await list()).open).toBe(1);
  });

  it.each([
    ['money that went out as rent', PLUMBER, 'rent'],
    ['money that came in as a bill payment', RENT, 'bill'],
  ])('refuses %s', async (_, bankLine, as) => {
    const { call, settle, lineIds, leaseId, propertyId } = await setUp([bankLine]);
    const bill = { propertyId, title: 'Water', category: 'utilities', amount: '1850.00' };
    const { id: billId } = await call('create_bill', { ...bill, dueOn: '2026-12-10' });
    const record = as === 'rent' ? { leaseId } : { billId };
    expect(await errorCode(settle({ lineId: lineIds[0], as, ...record }))).toBe('invalid_input');
  });

  it("never touches someone else's lease", async () => {
    const other = await setUp();
    const { settle, lineIds } = await setUp([RENT]);
    const attempt = settle({ lineId: lineIds[0], as: 'rent', leaseId: other.leaseId });
    expect(await errorCode(attempt)).toBe('not_found');
  });
});
