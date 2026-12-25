import { describe, expect, it } from 'vitest';
import { priceChange } from '../src/shared/bill-changes.ts';
import { asPerson, createUser, propertyInput } from './support.ts';

const monthly = (...amounts: number[]) =>
  amounts.map((cents, i) => ({ dueOn: `2026-${String(i + 1).padStart(2, '0')}-12`, cents }));

describe('whether the price of a bill changed', () => {
  it('compares a yearly bill with the one before it', () => {
    const insurance = [
      { dueOn: '2025-06-21', cents: 181_500 },
      { dueOn: '2026-06-21', cents: 214_500 },
    ];
    expect(priceChange(insurance, 12)).toEqual({
      beforeCents: 181_500,
      nowCents: 214_500,
      changedOn: '2026-06-21',
      perYearCents: 33_000,
    });
  });

  it('counts a monthly change twelve times a year', () => {
    expect(priceChange(monthly(9500, 9500, 9500, 11_000), 1)?.perYearCents).toBe(18_000);
  });

  it('says when the new price started, however long ago that was', () => {
    expect(priceChange(monthly(9500, 9500, 9500, 11_000, 11_000, 11_000), 1)?.changedOn).toBe('2026-04-12');
  });

  it('notices that something got cheaper', () => {
    expect(priceChange(monthly(9500, 9500, 9500, 8000), 1)?.perYearCents).toBe(-18_000);
  });

  it.each([
    ['a water bill, which is different every month', monthly(8310, 9125, 7790, 8804, 9410), 1],
    ['the first one', monthly(9500), 1],
    ['a price that never changed', monthly(9500, 9500, 9500, 9500), 1],
    ['a few cents', monthly(9500, 9500, 9500, 9540), 1],
  ] as const)('says nothing about %s', (_, payments, everyMonths) => {
    expect(priceChange(payments, everyMonths)).toBeNull();
  });
});

async function setUp() {
  const sam = await createUser();
  const { clusterId } = sam;
  const { id: propertyId } = await asPerson(sam)('create_property', propertyInput(clusterId));
  const on = (day: string) => asPerson(sam, { now: new Date(`${day}T18:00:00.000Z`) });
  const addBill = (day: string, fields: Record<string, unknown>) =>
    on(day)('create_bill', { propertyId, title: 'Insurance', category: 'insurance', ...fields });
  const compare = (day = '2026-12-23', input = {}) => on(day)('compare_bills', { clusterId, ...input });
  return { sam, clusterId, propertyId, on, addBill, compare };
}

describe('what went up', () => {
  it('goes by what was really paid', async () => {
    // #given
    const { on, addBill, compare, propertyId } = await setUp();
    const { id: billId } = await addBill('2025-06-01', {
      dueOn: '2025-06-21',
      amount: '1900.00',
      everyMonths: 12,
    });
    const { nextBillId } = await on('2025-06-21')('pay_bill', {
      billId,
      paidOn: '2025-06-21',
      amount: '1815.00',
    });
    await on('2026-06-01')('update_bill', { billId: nextBillId, amount: '2145.00' });
    // #when
    const { changes } = await compare('2026-06-02');
    // #then
    expect(changes).toEqual([
      {
        billId: nextBillId,
        propertyId,
        title: 'Insurance',
        everyMonths: 12,
        before: '1815.00',
        now: '2145.00',
        changedOn: '2026-06-21',
        perYear: '330.00',
      },
    ]);
  });

  it('doesn’t take the next bill for news while it only repeats the amount of the last one', async () => {
    // #given
    const { on, addBill, compare } = await setUp();
    const bill = { dueOn: '2026-06-21', amount: '1900.00', everyMonths: 12 };
    const { id: billId } = await addBill('2026-06-01', bill);
    await on('2026-06-21')('pay_bill', { billId, paidOn: '2026-06-21', amount: '1815.00' });
    // #when
    const { changes, ahead } = await compare('2026-06-22');
    // #then
    expect([changes, ahead.total]).toEqual([[], '1815.00']);
  });

  it('adds up a loan payment that is split in the books', async () => {
    // #given
    const { on, addBill, compare } = await setUp();
    const loan = { rate: '6', balance: '200000.00' };
    let { id: billId } = await addBill('2026-01-01', {
      title: 'Mortgage',
      category: 'mortgage_interest',
      dueOn: '2026-01-05',
      amount: '1500.00',
      everyMonths: 1,
      loan,
    });
    for (const month of ['01', '02', '03']) {
      const day = `2026-${month}-05`;
      billId = (await on(day)('pay_bill', { billId, paidOn: day })).nextBillId;
    }
    await on('2026-03-20')('update_bill', { billId, amount: '1560.00' });
    // #when
    const { changes } = await compare('2026-03-21');
    // #then
    expect(changes).toMatchObject([{ before: '1500.00', now: '1560.00', perYear: '720.00' }]);
  });

  it('compares this year’s property tax with last year’s, though each is a bill of its own', async () => {
    // #given
    const { on, addBill, compare } = await setUp();
    const tax = { title: 'Property tax', category: 'taxes' };
    const { id: billId } = await addBill('2025-12-01', { ...tax, dueOn: '2026-01-31', amount: '8900.00' });
    await on('2026-01-20')('pay_bill', { billId, paidOn: '2026-01-20' });
    await addBill('2026-12-01', { ...tax, dueOn: '2027-01-31', amount: '9400.00' });
    // #when
    const { changes } = await compare();
    // #then
    expect(changes).toMatchObject([{ title: 'Property tax', before: '8900.00', perYear: '500.00' }]);
  });

  it('doesn’t take a bill that comes more often for a cheaper one', async () => {
    // #given
    const { on, addBill, compare } = await setUp();
    const yearly = { dueOn: '2026-06-21', amount: '1200.00', everyMonths: 12 };
    const { id: billId } = await addBill('2026-06-01', yearly);
    const { nextBillId } = await on('2026-06-21')('pay_bill', { billId, paidOn: '2026-06-21' });
    await on('2026-07-01')('update_bill', { billId: nextBillId, amount: '600.00', everyMonths: 6 });
    // #then
    expect((await compare('2026-07-02')).changes).toEqual([]);
  });

  it('forgets a change after a year', async () => {
    // #given
    const { on, addBill, compare } = await setUp();
    const { id: billId } = await addBill('2024-06-01', {
      dueOn: '2024-06-21',
      amount: '100.00',
      everyMonths: 6,
    });
    const { nextBillId } = await on('2024-06-21')('pay_bill', { billId, paidOn: '2024-06-21' });
    await on('2024-12-01')('update_bill', { billId: nextBillId, amount: '200.00' });
    // #then
    expect([
      (await compare('2024-12-22')).changes.length,
      (await compare('2026-01-02')).changes.length,
    ]).toEqual([1, 0]);
  });

  it('puts what costs the most more first', async () => {
    // #given
    const { on, addBill, compare } = await setUp();
    for (const [title, before, now] of [
      ['Small', '100.00', '110.00'],
      ['Big', '100.00', '190.00'],
      ['Less', '100.00', '80.00'],
    ]) {
      const bill = { title, dueOn: '2025-12-20', amount: before, everyMonths: 12 };
      const { id: billId } = await addBill('2025-12-01', bill);
      const { nextBillId } = await on('2025-12-20')('pay_bill', { billId, paidOn: '2025-12-20' });
      await on('2026-12-01')('update_bill', { billId: nextBillId, amount: now });
    }
    // #then
    const { changes } = await compare();
    expect(changes.map(({ title }: { title: string }) => title)).toEqual(['Big', 'Small', 'Less']);
  });
});

describe('a yearly bill that is new in ypuf', () => {
  const setUpBooks = async () => {
    const given = await setUp();
    const { clusterId, propertyId, on } = given;
    const spend = (spentOn: string, amount: string, fields = {}) =>
      on(spentOn)('create_expense', {
        clusterId,
        propertyId,
        category: 'insurance',
        spentOn,
        amount,
        ...fields,
      });
    const isNew = () =>
      given.addBill('2026-12-01', { dueOn: '2027-01-11', amount: '2640.00', everyMonths: 12 });
    const before = async () =>
      (await given.compare()).changes.map((change: { before: string }) => change.before);
    return { ...given, spend, isNew, before };
  };

  it('is compared with what the books say about last year', async () => {
    const { spend, isNew, before } = await setUpBooks();
    await spend('2026-01-14', '2145.00');
    await isNew();
    expect(await before()).toEqual(['2145.00']);
  });

  it('isn’t compared with something from another time of the year', async () => {
    const { spend, isNew, before } = await setUpBooks();
    await spend('2026-07-14', '2145.00');
    await isNew();
    expect(await before()).toEqual([]);
  });

  it('doesn’t guess between two of last year’s', async () => {
    const { spend, isNew, before } = await setUpBooks();
    await spend('2026-01-14', '2145.00');
    await spend('2026-01-20', '610.00');
    await isNew();
    expect(await before()).toEqual([]);
  });

  it('isn’t compared with what another company got', async () => {
    const { spend, addBill, before } = await setUpBooks();
    await spend('2026-01-14', '2145.00', { vendor: 'State Farm' });
    const flood = { vendor: 'Flood Inc', dueOn: '2027-01-11', amount: '610.00', everyMonths: 12 };
    await addBill('2026-12-01', flood);
    expect(await before()).toEqual([]);
  });

  it('doesn’t share last year’s payment with another new bill', async () => {
    const { spend, isNew, addBill, before } = await setUpBooks();
    await spend('2026-01-14', '2145.00');
    await isNew();
    await addBill('2026-12-01', { title: 'Flood', dueOn: '2027-01-20', amount: '610.00', everyMonths: 12 });
    expect(await before()).toEqual([]);
  });

  it('keeps last year’s payment to the same company when another new bill could fit, too', async () => {
    // #given
    const { spend, addBill, before } = await setUpBooks();
    await spend('2026-01-14', '2145.00', { vendor: 'State Farm' });
    const nextYear = { dueOn: '2027-01-11', everyMonths: 12 };
    await addBill('2026-12-01', { ...nextYear, vendor: 'State Farm', amount: '2640.00' });
    await addBill('2026-12-01', { ...nextYear, title: 'Flood', amount: '610.00' });
    // #then
    expect(await before()).toEqual(['2145.00']);
  });

  it('takes the one that was paid to the same company', async () => {
    // #given
    const { spend, addBill, before } = await setUpBooks();
    await spend('2026-01-14', '2145.00', { vendor: 'State Farm' });
    await spend('2026-01-20', '610.00', { vendor: 'Flood Insurance Inc' });
    await addBill('2026-12-01', {
      vendor: 'state farm',
      dueOn: '2027-01-11',
      amount: '2640.00',
      everyMonths: 12,
    });
    // #then
    expect(await before()).toEqual(['2145.00']);
  });
});

describe('the next 12 months', () => {
  it('counts each bill as often as it comes', async () => {
    const { addBill, compare, propertyId } = await setUp();
    await addBill('2026-12-01', { title: 'Lawn', dueOn: '2027-01-12', amount: '95.00', everyMonths: 1 });
    await addBill('2026-12-01', { title: 'HOA', dueOn: '2027-02-01', amount: '300.00', everyMonths: 3 });
    await addBill('2026-12-01', { title: 'Gate', dueOn: '2027-03-01', amount: '500.00' });
    expect((await compare()).ahead).toEqual({
      total: '2840.00',
      properties: [{ propertyId, total: '2840.00' }],
      unknown: [],
    });
  });

  it('goes by about how much, or by last time, when the amount isn’t known', async () => {
    // #given
    const { on, addBill, compare } = await setUp();
    await addBill('2026-12-01', {
      title: 'Property tax',
      category: 'taxes',
      dueOn: '2027-01-31',
      estimate: '9000.00',
    });
    const { id: billId } = await addBill('2026-12-01', { dueOn: '2026-12-20', everyMonths: 12 });
    await on('2026-12-20')('pay_bill', { billId, paidOn: '2026-12-20', amount: '1000.00' });
    // #then
    expect((await compare()).ahead.total).toBe('10000.00');
  });

  it('counts an unpaid bill even when the one after it is on the list, too', async () => {
    // #given
    const { on, addBill, compare } = await setUp();
    const { id: billId } = await addBill('2026-12-01', {
      dueOn: '2026-12-20',
      amount: '2400.00',
      everyMonths: 12,
    });
    const { expenseId } = await on('2026-12-20')('pay_bill', { billId, paidOn: '2026-12-20' });
    await on('2026-12-21')('delete_expense', { expenseId });
    // #then
    expect((await compare()).ahead.total).toBe('4800.00');
  });

  it('names a bill that nobody knows the amount of', async () => {
    const { addBill, compare, propertyId } = await setUp();
    await addBill('2026-12-01', { title: 'Gate', dueOn: '2027-03-01' });
    expect((await compare()).ahead).toEqual({
      total: '0.00',
      properties: [],
      unknown: [{ propertyId, title: 'Gate' }],
    });
  });

  it('can be for one rental', async () => {
    const { sam, clusterId, addBill, compare } = await setUp();
    await addBill('2026-12-01', { dueOn: '2027-03-01', amount: '10.00' });
    const other = await asPerson(sam)('create_property', propertyInput(clusterId, { street: '9 Other St' }));
    expect((await compare('2026-12-23', { propertyId: other.id })).ahead.total).toBe('0.00');
  });
});
