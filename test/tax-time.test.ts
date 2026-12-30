import { describe, expect, it } from 'vitest';
import { worksheetCsv } from '../src/server/worksheet-csv.ts';
import type { TaxColumn, TaxWorksheet } from '../src/shared/tax-time.ts';
import { FORM_LINES, receiptPercent, sumOfAmounts, yearToWorkOn } from '../src/shared/tax-time.ts';
import type { YearEndCheck } from '../src/shared/year-end.ts';
import { JPEG } from './samples.ts';
import {
  addMember,
  asAgent,
  asPerson,
  createUser,
  errorCode,
  leaseInput,
  propertyInput,
  sendFile,
} from './support.ts';

const HOUSE = {
  nickname: 'Creek house',
  purchasedOn: '2025-02-08',
  purchasePrice: '200000.00',
  landSharePercent: 20,
};

async function setUp(house: Record<string, unknown> = HOUSE) {
  const sam = await createUser();
  const { clusterId } = sam;
  const call = asPerson(sam);
  const { id: propertyId } = await call('create_property', propertyInput(clusterId, house));
  const spend = (fields: Record<string, unknown> = {}) =>
    call('create_expense', {
      clusterId,
      propertyId,
      spentOn: '2026-06-15',
      amount: '100.00',
      category: 'repairs',
      ...fields,
    });
  const worksheet = (year = 2026): Promise<TaxWorksheet> => call('get_tax_worksheet', { clusterId, year });
  const column = async (year = 2026): Promise<TaxColumn> => {
    const [only] = (await worksheet(year)).columns;
    if (!only) throw new Error('The worksheet has no columns');
    return only;
  };
  const checks = (): Promise<YearEndCheck[]> => call('check_tax_year', { clusterId, year: 2026 });
  return { sam, clusterId, call, propertyId, spend, worksheet, column, checks };
}

describe('the questions before a tax return', () => {
  const answer = async ({ call, clusterId, checks }: Awaited<ReturnType<typeof setUp>>, isFine = true) => {
    const [first] = await checks();
    await call('answer_tax_question', { clusterId, year: 2026, questionId: first?.id, isFine });
    return first?.id;
  };
  const answered = (checks: YearEndCheck[]) =>
    checks.filter(({ isAnswered }) => isAnswered).map(({ id }) => id);

  it('stay answered for everybody in the account, until somebody takes that back', async () => {
    // #given
    const mine = await setUp();
    const helper = await createUser('Helper');
    await addMember(mine.clusterId, helper, 'manager');
    // #when
    const id = await answer(mine);
    // #then
    const theirs = await asPerson(helper)('check_tax_year', { clusterId: mine.clusterId, year: 2026 });
    expect([answered(await mine.checks()), answered(theirs)]).toEqual([[id], [id]]);
    await answer(mine, false);
    expect(answered(await mine.checks())).toEqual([]);
  });

  it('come back once they say something else', async () => {
    // #given
    const { spend, checks, ...rest } = await setUp();
    await spend({ category: 'improvement', amount: '4000.00' });
    const without = async () => (await checks()).find(({ kind }) => kind === 'no_receipt');
    const before = await without();
    await rest.call('answer_tax_question', {
      clusterId: rest.clusterId,
      year: 2026,
      questionId: before?.id,
      isFine: true,
    });
    const isAnswered = (await without())?.isAnswered;
    // #when
    await spend({ category: 'improvement', amount: '5000.00' });
    // #then
    expect([isAnswered, (await without())?.isAnswered]).toEqual([true, false]);
  });

  it('come back when they are about something else, even if they sound the same', async () => {
    // #given
    const { call, clusterId, spend, checks } = await setUp();
    const without = async () => (await checks()).find(({ kind }) => kind === 'no_receipt');
    const { id: expenseId } = await spend({ category: 'improvement', amount: '4000.00' });
    const before = await without();
    await call('answer_tax_question', { clusterId, year: 2026, questionId: before?.id, isFine: true });
    // #when
    await call('delete_expense', { expenseId });
    await spend({ category: 'improvement', amount: '4000.00' });
    // #then
    const after = await without();
    expect([after?.title, after?.isAnswered]).toEqual([before?.title, false]);
  });

  it('can be answered however long the words of an expense are', async () => {
    // #given
    const { call, clusterId, spend, checks } = await setUp();
    const description = `Replaced the water heater\nand the pan under it. ${'More about it. '.repeat(60)}`;
    await spend({ amount: '3000.00', description });
    const question = async () => (await checks()).find(({ kind }) => kind === 'may_be_improvement');
    // #when
    const input = { clusterId, year: 2026, questionId: (await question())?.id, isFine: true };
    await call('answer_tax_question', input);
    // #then
    expect((await question())?.isAnswered).toBe(true);
  });

  it('are asked again the next year', async () => {
    // #given
    const mine = await setUp({ ...HOUSE, purchasedOn: null });
    await answer(mine);
    // #when
    const nextYear = await mine.call('check_tax_year', { clusterId: mine.clusterId, year: 2027 });
    // #then
    expect(answered(nextYear)).toEqual([]);
  });

  it('are for a person to answer, not for an AI', async () => {
    const { sam, clusterId, checks } = await setUp();
    const [first] = await checks();
    const input = { clusterId, year: 2026, questionId: first?.id, isFine: true };
    expect(await errorCode(asAgent(sam)('answer_tax_question', input))).toBe('forbidden');
  });
});

describe('the tax worksheet', () => {
  it('fills in line 18 from the price, the land, and the day', async () => {
    // #given
    const { column } = await setUp();

    // #when
    const { depreciation } = await column(2025);

    // #then
    // $160,000 of building in February: the example in Publication 527
    expect(depreciation).toMatchObject({
      total: '5091.20',
      missing: [],
      items: [
        { label: 'The building', cost: '160000.00', years: 27.5, percent: '3.182%', amount: '5091.20' },
      ],
    });
  });

  it('fills in line 3 with what tenants paid and what was kept from a deposit', async () => {
    // #given
    const { call, propertyId, column } = await setUp();
    const { id: leaseId } = await call(
      'create_lease',
      leaseInput(propertyId, { startsOn: '2026-01-01', endsOn: '2026-06-30', deposit: '1500.00' }),
    );
    await call('record_payment', { leaseId, paidOn: '2026-02-01', amount: '1850.00' });
    await call('end_lease', { leaseId, movedOutOn: '2026-06-30' });
    const kept = [{ what: 'Broken blinds', amount: '120.00' }];
    await call('settle_deposit', { leaseId, settledOn: '2026-07-10', deductions: kept });

    // #when
    const { rent } = await column();

    // #then
    expect(rent).toBe('1970.00');
  });

  it('adds depreciation to the other lines', async () => {
    // #given
    const { spend, column } = await setUp();
    await spend({ amount: '250.00' });

    // #when
    const { lines, totalExpenses, net } = await column();

    // #then
    expect(lines.map(({ scheduleELine, total }) => [scheduleELine, total])).toEqual([['14', '250.00']]);
    expect({ totalExpenses, net }).toEqual({ totalExpenses: '6067.60', net: null });
  });

  it('spreads an improvement over years, by the day it was ready to use', async () => {
    // #given
    const { spend, column } = await setUp();
    await spend({ category: 'improvement', amount: '12000.00', name: 'New roof', inServiceOn: '2026-07-10' });

    // #when
    const { depreciation, improvementTotal } = await column();

    // #then
    expect(depreciation.items[1]).toMatchObject({ label: 'New roof', percent: '1.667%', amount: '200.04' });
    expect(improvementTotal).toBe('12000.00');
  });

  it('keeps depreciating an improvement from an earlier year', async () => {
    // #given
    const { spend, column } = await setUp();
    await spend({ category: 'improvement', amount: '10000.00', spentOn: '2025-03-01' });

    // #when
    const { depreciation } = await column();

    // #then
    expect(depreciation.items[1]?.amount).toBe('363.60');
  });

  it('leaves a new fridge to the tax preparer', async () => {
    // #given
    const { spend, column } = await setUp();
    await spend({ category: 'improvement', amount: '1100.00', name: 'Fridge', depreciatesAs: 'five_year' });

    // #when
    const { depreciation } = await column();

    // #then
    expect(depreciation.forPreparer).toMatchObject([{ label: 'Fridge', cost: '1100.00', why: 'five_year' }]);
  });

  it('says what it needs before it can work out depreciation', async () => {
    // #given
    const { column } = await setUp({ purchasedOn: '2025-02-08' });

    // #when
    const { depreciation } = await column();

    // #then
    expect(depreciation).toMatchObject({ total: '0.00', missing: ['price', 'land_share'] });
  });

  it('lists what line 19 is made of, in the owner’s words', async () => {
    // #given
    const { spend, column } = await setUp();
    await spend({ category: 'other', name: 'HOA dues', amount: '480.00' });
    await spend({ category: 'other', name: 'Gate remote', amount: '25.00' });

    // #when
    const { others } = await column();

    // #then
    expect(others.map(({ label, total }) => [label, total])).toEqual([
      ['HOA dues', '480.00'],
      ['Gate remote', '25.00'],
    ]);
  });

  it('says how much has a receipt', async () => {
    // #given
    const { call, clusterId, spend, column } = await setUp();
    const { id: expenseId } = await spend({ amount: '60.00' });
    await spend({ amount: '40.00' });
    const link = await call('create_upload', { clusterId, kind: 'receipt', name: 'r.jpg', expenseId });
    await sendFile(link.uploadUrl, JPEG);

    // #when
    const { receipts } = await column();

    // #then
    expect(receipts).toEqual({ covered: '60.00', spent: '100.00', without: 1 });
  });

  it('says when an owner files another form', async () => {
    // #given
    const { call, clusterId, propertyId, column } = await setUp();
    const { id: ownerId } = await call('create_owner', {
      clusterId,
      name: 'Oak Partners',
      kind: 'partnership',
    });
    await call('set_property_owners', { propertyId, owners: [{ ownerId, percent: 100 }] });

    // #when
    const { filing } = await column();

    // #then
    expect(filing.form).toBe('form_8825');
  });

  it('keeps costs without a property out of the columns', async () => {
    // #given
    const { spend, worksheet } = await setUp();
    await spend({ propertyId: null, amount: '80.00' });

    // #when
    const { shared } = await worksheet();

    // #then
    expect(shared).toEqual({ count: 1, total: '80.00' });
  });

  it('leaves out a property that was bought later', async () => {
    // #given
    const { worksheet } = await setUp();

    // #then
    expect((await worksheet(2024)).columns).toEqual([]);
  });
});

describe('days rented', () => {
  it('keeps the days of each year apart', async () => {
    // #given
    const { call, propertyId, column } = await setUp();

    // #when
    await call('set_tax_days', { propertyId, year: 2026, daysRented: 300 });
    await call('set_tax_days', { propertyId, year: 2026, daysPersonal: 20 });

    // #then
    const [now, before] = [await column(2026), await column(2025)];
    expect([now.daysRented, now.daysPersonal, before.daysRented]).toEqual([300, 20, null]);
  });

  it('refuses more days than the year had', async () => {
    // #given
    const { call, propertyId } = await setUp();

    // #when
    const code = await errorCode(
      call('set_tax_days', { propertyId, year: 2026, daysRented: 360, daysPersonal: 6 }),
    );

    // #then
    expect(code).toBe('invalid_input');
  });
});

describe('the year-end check', () => {
  it('looks at what is in the books', async () => {
    // #given
    const { spend, checks } = await setUp();
    await spend({ category: 'taxes' });
    await spend({ category: 'auto_travel' });
    await spend({ vendor: 'Miguel Ortiz', amount: '6800.00', description: 'Roof' });

    // #when
    const kinds = (await checks()).map(({ kind }) => kind);

    // #then
    expect(kinds).toEqual(['no_insurance', 'may_be_improvement', 'contractor']);
  });
});

describe('repair or improvement', () => {
  const ask = async (spent: string) => {
    const { call, clusterId, propertyId, spend } = await setUp();
    await spend({ amount: spent });
    return call('advise_on_work', {
      clusterId,
      propertyId,
      year: 2026,
      amount: '3000.00',
      facts: ['replaced'],
    });
  };

  it('knows the limit for small landlords on that building', async () => {
    // #when
    const advice = await ask('3100.00');

    // #then
    // 2% of a $160,000 building
    expect(advice).toMatchObject({
      leansTo: 'improvement',
      building: { spentCents: 310000, limitCents: 320000 },
      waysToDeductNow: [{ title: 'You spent little on this building this year' }],
    });
  });

  it('doesn’t offer that above the limit', async () => {
    expect((await ask('3200.01')).waysToDeductNow).toEqual([]);
  });
});

describe('the worksheet as a spreadsheet', () => {
  it('has every line of the form in order', () => {
    expect(FORM_LINES.map(({ line }) => line).join(' ')).toBe(
      '3 5 6 7 8 9 10 11 12 13a 13b 14 15 16 17 18 19 20 21',
    );
  });

  it('has a column for each property and one for all together', async () => {
    // #given
    const { call, clusterId, spend, worksheet } = await setUp();
    await call('create_property', propertyInput(clusterId, { street: '2 Other St' }));
    await spend({ category: 'insurance', amount: '1200.00' });

    // #when
    const csv = worksheetCsv(await worksheet());

    // #then
    expect(csv).toContain('Line (2026 Schedule E),Tax year 2026,2 Other St,Creek house,All together');
    expect(csv).toContain('\r\n9,Insurance,,1200.00,1200.00\r\n');
  });

  it('adds up only what is known', () => {
    expect([sumOfAmounts([null, '1.10', '2.20']), sumOfAmounts([null])]).toEqual(['3.30', null]);
  });
});

describe('which year to work on', () => {
  it.each([
    ['2027-01-05', 2026],
    ['2027-04-30', 2026],
    ['2027-05-01', 2027],
    ['2026-12-24', 2026],
  ])('on %s it is %i', (today, year) => {
    expect(yearToWorkOn(today)).toBe(year);
  });
});

describe('how much has a receipt', () => {
  it.each([
    ['999.00', '1000.00', 99],
    ['1000.00', '1000.00', 100],
    ['0.00', '1000.00', 0],
    ['0.00', '0.00', null],
  ])('says %s of %s is %s%%', (covered, spent, percent) => {
    expect(receiptPercent({ covered, spent, without: 1 })).toBe(percent);
  });

  it('counts shared costs for the whole year, so it matches the list of expenses', async () => {
    // #given
    const { call, clusterId, spend, worksheet } = await setUp();
    await spend();
    await spend({ propertyId: null });

    // #when
    const { receipts } = await worksheet();

    // #then
    const { count } = await call('list_expenses', { clusterId, year: 2026, hasReceipt: false });
    expect(receipts.without).toBe(count);
  });
});
