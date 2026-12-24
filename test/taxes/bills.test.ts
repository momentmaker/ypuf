import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { addTaxBills } from '../../src/server/taxes/bills.ts';
import type { Bill } from '../../src/shared/records.ts';
import { addMember, asAgent, asPerson, contextFor, createUser, NOW, propertyInput } from '../support.ts';
import { CREEK_HOUSE, seedCounty } from './homes.ts';

const DAY = 24 * 60 * 60 * 1000;
const at = (date: string) => new Date(`${date}T18:00:00.000Z`);

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM properties').run();
  await seedCounty();
});

async function run(now = NOW, vars = {}): Promise<void> {
  const { actor: _, ...base } = contextFor({ userId: '', agentName: null, canWrite: false }, now, vars);
  await addTaxBills(base);
}

async function setUp(overrides: Record<string, unknown> = {}) {
  const sam = await createUser('Sam');
  const { clusterId } = sam;
  const call = asPerson(sam);
  const { id: propertyId } = await call('create_property', propertyInput(clusterId, overrides));
  const bills = (): Promise<Bill[]> => call('list_bills', { clusterId });
  const payTax = (spentOn: string, amount: string) =>
    call('create_expense', { clusterId, propertyId, spentOn, amount, category: 'taxes' });
  return { sam, clusterId, call, propertyId: propertyId as string, bills, payTax };
}

describe('the property tax bill that adds itself', () => {
  it('is due January 31, with no amount until the owner knows it', async () => {
    // #given
    const { propertyId, bills } = await setUp();
    // #when
    await run();
    // #then
    expect(await bills()).toMatchObject([
      { propertyId, title: 'Property tax', category: 'taxes', dueOn: '2027-01-31', amount: null },
    ]);
  });

  it.each([
    ['2026-10-14', []],
    ['2026-10-15', ['2027-01-31']],
    ['2027-01-31', ['2027-01-31']],
    ['2027-02-01', []],
  ])('on %s, adds %j', async (today, dueDates) => {
    // #given
    const { bills } = await setUp();
    // #when
    await run(at(today));
    // #then
    expect((await bills()).map(({ dueOn }) => dueOn)).toEqual(dueDates);
  });

  it('is added only once', async () => {
    // #given
    const { bills } = await setUp();
    // #when
    await run();
    await run(new Date(NOW.getTime() + DAY));
    // #then
    expect(await bills()).toHaveLength(1);
  });

  it('stays gone after the owner deletes it', async () => {
    // #given
    const { call, bills } = await setUp();
    await run();
    const [bill] = await bills();
    await call('delete_bill', { billId: bill?.id });
    // #when
    await run();
    // #then
    expect(await bills()).toEqual([]);
  });

  it('comes back the next fall', async () => {
    // #given
    const { call, bills } = await setUp();
    await run();
    const [bill] = await bills();
    await call('pay_bill', { billId: bill?.id, paidOn: '2026-12-30', amount: '7800.00' });
    // #when
    await run(at('2027-11-02'));
    // #then
    expect((await bills()).map(({ dueOn, expenseId }) => [dueOn, expenseId !== null])).toEqual([
      ['2027-01-31', true],
      ['2028-01-31', false],
    ]);
  });

  it('is in the log as ypuf’s own work', async () => {
    // #given
    const { call, clusterId } = await setUp();
    // #when
    await run();
    // #then
    const [latest] = await call('list_activity', { clusterId });
    expect(latest).toMatchObject({ agent: 'ypuf', summary: 'Add bill Property tax, due 2027-01-31' });
  });

  it('is added for a cluster that only has a manager', async () => {
    // #given
    const { clusterId, bills } = await setUp();
    const pat = await createUser('Pat');
    await addMember(clusterId, pat, 'manager');
    const others = env.DB.prepare(
      `UPDATE memberships SET role = 'viewer' WHERE cluster_id = ? AND role = 'admin'`,
    );
    await others.bind(clusterId).run();
    // #when
    await run();
    // #then
    expect(await bills()).toHaveLength(1);
  });

  it('is never added in a demo, where the hourly job would change what visitors see', async () => {
    // #given
    const { bills } = await setUp();
    // #when
    await run(NOW, { DEMO: 'on' });
    // #then
    expect(await bills()).toEqual([]);
  });
});

describe('a rental that needs no tax bill from ypuf', () => {
  it('is outside Texas', async () => {
    // #given
    const { bills } = await setUp({ state: 'OK', zip: '73301' });
    // #when
    await run();
    // #then
    expect(await bills()).toEqual([]);
  });

  it('has one that the owner added', async () => {
    // #given
    const { call, propertyId, bills } = await setUp();
    const mine = { propertyId, title: 'County taxes', category: 'taxes', amount: '6214.80' };
    await call('create_bill', { ...mine, dueOn: '2027-01-31' });
    // #when
    await run();
    // #then
    expect((await bills()).map(({ title }) => title)).toEqual(['County taxes']);
  });

  it('has its tax paid already', async () => {
    // #given
    const { bills, payTax } = await setUp();
    await payTax('2026-12-02', '6214.80');
    // #when
    await run();
    // #then
    expect(await bills()).toEqual([]);
  });

  it('has a mortgage that sets money aside for it', async () => {
    // #given
    const { call, propertyId, bills } = await setUp();
    await call('create_bill', {
      propertyId,
      title: 'Mortgage',
      category: 'mortgage_interest',
      amount: '2100.00',
      dueOn: '2027-01-01',
      everyMonths: 1,
      loan: { rate: '6.5', balance: '210000.00', escrow: '640.00' },
    });
    // #when
    await run();
    // #then
    expect((await bills()).map(({ title }) => title)).toEqual(['Mortgage']);
  });

  it('has a lender that pays it', async () => {
    // #given
    const { call, propertyId, bills } = await setUp();
    await call('set_tax_payer', { propertyId, lenderPays: true });
    // #when
    await run();
    // #then
    expect(await bills()).toEqual([]);
  });
});

describe('about how much it will be', () => {
  const estimateFrom = async (bills: () => Promise<Bill[]>) => {
    await run();
    return (await bills())[0]?.estimate;
  };

  it('is the county’s value at the usual rate when there is nothing better', async () => {
    const { bills } = await setUp();
    expect(await estimateFrom(bills)).toBe('8000.00');
  });

  it('is what the owner paid last time', async () => {
    // #given
    const { bills, payTax } = await setUp();
    await payTax('2025-12-20', '3000.00');
    await payTax('2026-01-28', '4283.10');
    // #then
    expect(await estimateFrom(bills)).toBe('7300.00');
  });

  it('moves with the county’s value since then', async () => {
    // #given
    await seedCounty({ homes: [{ ...CREEK_HOUSE, lastYearValue: 500_000 }] });
    const { bills, payTax } = await setUp();
    await payTax('2026-01-28', '10000.00');
    // #then
    expect(await estimateFrom(bills)).toBe('8000.00');
  });

  it('doesn’t drop because a cap holds the taxed value under last year’s market value', async () => {
    // #given
    const capped = { ...CREEK_HOUSE, marketValue: 500_000, appraisedValue: 400_000, lastYearValue: 500_000 };
    await seedCounty({ homes: [capped] });
    const { bills, payTax } = await setUp();
    await payTax('2026-01-28', '8000.00');
    // #then
    expect(await estimateFrom(bills)).toBe('8000.00');
  });

  it('is the county’s value at the owner’s own rate, when they gave it', async () => {
    // #given
    const { call, propertyId, bills, payTax } = await setUp();
    await payTax('2026-01-28', '4283.10');
    await call('set_tax_rate', { propertyId, taxRate: 1.76 });
    // #then
    expect(await estimateFrom(bills)).toBe('7000.00');
  });

  it('goes by the taxed value when a cap holds it down', async () => {
    // #given
    await seedCounty({ homes: [{ ...CREEK_HOUSE, appraisedValue: 300_000 }] });
    const { bills } = await setUp();
    // #then
    expect(await estimateFrom(bills)).toBe('6000.00');
  });

  it('is unknown when the county has no such home and nothing was paid before', async () => {
    const { bills } = await setUp({ street: '7 Nowhere Ln' });
    expect(await estimateFrom(bills)).toBeNull();
  });

  it('is gone once the real amount is in', async () => {
    // #given
    const { call, bills } = await setUp();
    await run();
    const [bill] = await bills();
    // #when
    await call('update_bill', { billId: bill?.id, amount: '7911.42' });
    // #then
    expect(await bills()).toMatchObject([{ amount: '7911.42', estimate: null }]);
  });

  it('shows on the home screen while the amount is unknown', async () => {
    // #given
    const { call } = await setUp();
    await run();
    // #when
    const home = await call('get_home', { today: '2026-12-23' });
    // #then
    expect(home.homes[0].needs).toMatchObject([{ kind: 'bill', amount: null, estimate: '8000.00' }]);
  });
});

describe('when the lender pays', () => {
  const lenderPays = async (property: Awaited<ReturnType<typeof setUp>>, is = true) =>
    property.call('set_tax_payer', { propertyId: property.propertyId, lenderPays: is });

  it('deletes no bill by itself, because an AI may say so too', async () => {
    // #given
    const sams = await setUp();
    await run();
    // #when
    await asAgent(sams.sam)('set_tax_payer', { propertyId: sams.propertyId, lenderPays: true });
    // #then
    expect(await sams.bills()).toHaveLength(1);
  });

  it('shows with the property’s taxes', async () => {
    // #given
    const sams = await setUp();
    // #when
    await lenderPays(sams);
    // #then
    expect(await sams.call('get_tax_case', { propertyId: sams.propertyId })).toMatchObject({
      lenderPays: true,
    });
  });

  it('gets the bill back once the owner pays it themselves', async () => {
    // #given
    const sams = await setUp();
    await run();
    const [bill] = await sams.bills();
    await lenderPays(sams);
    await sams.call('delete_bill', { billId: bill?.id });
    // #when
    await lenderPays(sams, false);
    await run();
    // #then
    expect(await sams.bills()).toMatchObject([{ title: 'Property tax', estimate: '8000.00' }]);
  });
});
