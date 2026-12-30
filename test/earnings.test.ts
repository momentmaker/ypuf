import { describe, expect, it } from 'vitest';
import { emptyTime, monthsCounted } from '../src/shared/earnings.ts';
import { asPerson, createUser, leaseInput, propertyInput } from './support.ts';

const TODAY = '2026-12-23';

async function setUp() {
  const sam = await createUser();
  const { clusterId } = sam;
  const call = asPerson(sam);
  const { id: propertyId } = await call('create_property', propertyInput(clusterId));
  const { id: leaseId } = await call(
    'create_lease',
    leaseInput(propertyId, { startsOn: '2025-10-01', rent: '2000.00' }),
  );
  const pay = (paidOn: string, amount = '2000.00') => call('record_payment', { leaseId, paidOn, amount });
  const spend = (spentOn: string, amount: string, category: string, fields = {}) =>
    call('create_expense', { clusterId, propertyId, spentOn, amount, category, ...fields });
  const earnings = (year = 2026, today = TODAY) => call('get_earnings', { clusterId, year, today });
  const first = async (year?: number, today?: string) => (await earnings(year, today)).properties[0];
  return { clusterId, propertyId, leaseId, call, pay, spend, earnings, first };
}

describe('what a rental makes', () => {
  it('is the rent minus everything, a month', async () => {
    // #given
    const { pay, spend, first } = await setUp();
    for (const month of ['01', '02', '03']) await pay(`2026-${month}-01`);
    await spend('2026-01-20', '1200.00', 'taxes');
    await spend('2026-02-03', '300.00', 'repairs');
    await spend('2026-03-05', '900.00', 'mortgage_interest');
    await spend('2026-03-05', '600.00', 'principal');
    // #when
    const house = await first(2026, '2026-03-31');
    // #then
    expect(house).toMatchObject({
      rent: '6000.00',
      costs: '1500.00',
      loan: '1500.00',
      left: '3000.00',
      perMonth: '1000.00',
      months: 3,
    });
  });

  it('can be less than nothing', async () => {
    const { pay, spend, first } = await setUp();
    await pay('2026-01-01');
    await spend('2026-01-08', '2600.00', 'repairs');
    expect((await first(2026, '2026-01-31')).perMonth).toBe('-600.00');
  });

  it('is also there without what was bought to last', async () => {
    // #given
    const { pay, spend, first } = await setUp();
    await pay('2026-01-01');
    await spend('2026-01-08', '5000.00', 'improvement');
    // #then
    expect(await first(2026, '2026-01-31')).toMatchObject({
      improvements: '5000.00',
      perMonth: '-3000.00',
      perMonthWithoutImprovements: '2000.00',
    });
  });

  it('names what was bought to last when it was one thing', async () => {
    // #given
    const { spend, first } = await setUp();
    await spend('2026-01-08', '5000.00', 'improvement', { description: 'New AC' });
    const one = (await first()).onlyImprovement;
    // #when
    await spend('2026-02-08', '900.00', 'improvement', { description: 'New fridge' });
    // #then
    expect([one, (await first()).onlyImprovement]).toEqual(['New AC', null]);
  });

  it('counts what was kept from a deposit', async () => {
    // #given
    const { call, leaseId, pay, first } = await setUp();
    await pay('2026-01-01');
    await call('end_lease', { leaseId, movedOutOn: '2026-01-31' });
    await call('settle_deposit', {
      leaseId,
      settledOn: '2026-02-10',
      deductions: [{ what: 'Broken window', amount: '150.00' }],
    });
    // #then
    expect((await first()).rent).toBe('2150.00');
  });

  it('says how much less is owed on the loan, without the escrow', async () => {
    // #given
    const { clusterId, propertyId, call, first } = await setUp();
    await call('create_payment', {
      clusterId,
      propertyId,
      spentOn: '2026-01-05',
      amount: '1500.00',
      parts: [
        { category: 'mortgage_interest', amount: '900.00' },
        { category: 'principal', amount: '400.00', name: 'Loan principal' },
        { category: 'principal', amount: '200.00', name: 'Escrow' },
      ],
    });
    // #then
    expect(await first(2026, '2026-01-31')).toMatchObject({ loan: '1500.00', loanPaidDown: '400.00' });
  });

  it('counts property tax once when the lender pays it out of the escrow', async () => {
    // #given
    const { clusterId, propertyId, call, pay, spend, first } = await setUp();
    await pay('2026-01-01');
    await call('set_tax_payer', { propertyId, lenderPays: true });
    await call('create_payment', {
      clusterId,
      propertyId,
      spentOn: '2026-01-05',
      amount: '1500.00',
      parts: [
        { category: 'mortgage_interest', amount: '1000.00' },
        { category: 'principal', amount: '500.00', name: 'Escrow' },
      ],
    });
    await spend('2026-01-20', '450.00', 'taxes');
    // #then
    expect(await first(2026, '2026-01-31')).toMatchObject({ costs: '0.00', loan: '1500.00', left: '500.00' });
    const summary = await call('summarize_expenses', { clusterId, year: 2026 });
    expect(summary.paidFromEscrow).toEqual([{ propertyId, amount: '450.00' }]);
  });

  it('counts insurance once, too, when it comes out of the escrow', async () => {
    // #given
    const { clusterId, propertyId, call, pay, spend, first } = await setUp();
    await pay('2026-01-01');
    await call('create_payment', {
      clusterId,
      propertyId,
      spentOn: '2026-01-05',
      amount: '1600.00',
      parts: [
        { category: 'mortgage_interest', amount: '1000.00' },
        { category: 'principal', amount: '600.00', name: 'Escrow' },
      ],
    });
    await spend('2026-01-20', '400.00', 'taxes');
    await spend('2026-01-21', '200.00', 'insurance');
    // #then
    expect(await first(2026, '2026-01-31')).toMatchObject({ costs: '0.00', loan: '1600.00', left: '400.00' });
  });

  it('counts what the owner pays besides the escrow', async () => {
    // #given
    const { clusterId, propertyId, call, spend, first } = await setUp();
    await call('create_payment', {
      clusterId,
      propertyId,
      spentOn: '2026-01-05',
      amount: '1400.00',
      parts: [
        { category: 'mortgage_interest', amount: '1000.00' },
        { category: 'principal', amount: '400.00', name: 'Escrow' },
      ],
    });
    await spend('2026-01-20', '400.00', 'taxes');
    await spend('2026-01-21', '200.00', 'insurance');
    // #then
    expect((await first(2026, '2026-01-31')).costs).toBe('200.00');
  });

  describe('insurance that the owner pays while the lender sets money aside', () => {
    const withEscrow = async () => {
      const given = await setUp();
      const { clusterId, propertyId, call } = given;
      await call('create_payment', {
        clusterId,
        propertyId,
        spentOn: '2026-01-05',
        amount: '1900.00',
        parts: [
          { category: 'mortgage_interest', amount: '1000.00' },
          { category: 'principal', amount: '900.00', name: 'Escrow' },
        ],
      });
      return given;
    };

    it('counts while no tax is in the books, because the escrow may be for that', async () => {
      const { spend, first } = await withEscrow();
      await spend('2026-01-21', '200.00', 'insurance');
      expect((await first(2026, '2026-01-31')).costs).toBe('200.00');
    });

    it('counts when it was a bill, because the lender would have paid that', async () => {
      // #given
      const { propertyId, call, spend, first } = await withEscrow();
      await spend('2026-01-20', '400.00', 'taxes');
      const insurance = { title: 'Insurance', category: 'insurance', dueOn: '2026-01-25', amount: '200.00' };
      const { id: billId } = await call('create_bill', { propertyId, ...insurance });
      await call('pay_bill', { billId, paidOn: '2026-01-25' });
      // #then
      expect((await first(2026, '2026-01-31')).costs).toBe('200.00');
    });

    it('counts when the bank saw it', async () => {
      // #given
      const { clusterId, propertyId, call, spend, first } = await withEscrow();
      await spend('2026-01-20', '400.00', 'taxes');
      const line = { postedOn: '2026-01-26', description: 'STATE FARM', amount: '-200.00' };
      await call('import_bank_lines', { clusterId, lines: [line] });
      const [{ id: lineId }] = (await call('list_bank_lines', { clusterId })).lines;
      const answer = { as: 'expense', propertyId, category: 'insurance' };
      await call('settle_bank_lines', { clusterId, decisions: [{ lineId, ...answer }] });
      // #then
      expect((await first(2026, '2026-01-31')).costs).toBe('200.00');
    });
  });

  it('names a big cost that isn’t in the books', async () => {
    const { pay, spend, first } = await setUp();
    await pay('2026-01-01');
    await spend('2026-01-20', '1200.00', 'taxes');
    expect((await first()).missing).toEqual(['insurance']);
  });

  it('doesn’t miss tax or insurance that the lender sets money aside for', async () => {
    // #given
    const { clusterId, propertyId, call, first } = await setUp();
    await call('create_payment', {
      clusterId,
      propertyId,
      spentOn: '2026-01-05',
      amount: '1500.00',
      parts: [
        { category: 'mortgage_interest', amount: '1000.00' },
        { category: 'principal', amount: '500.00', name: 'Escrow' },
      ],
    });
    // #then
    expect((await first()).missing).toEqual([]);
  });

  it('starts counting where the books start', async () => {
    const { pay, first } = await setUp();
    for (const month of ['10', '11', '12']) await pay(`2026-${month}-01`);
    expect(await first()).toMatchObject({ months: 3, perMonth: '2000.00' });
  });

  it('counts from January when there is anything from the year before', async () => {
    const { pay, first } = await setUp();
    await pay('2025-12-01');
    await pay('2026-10-01');
    expect((await first()).months).toBe(12);
  });
});

describe('all of the rentals', () => {
  it('share what was spent for all of them', async () => {
    // #given
    const { clusterId, call, pay, earnings } = await setUp();
    await pay('2026-01-01');
    await call('create_expense', {
      clusterId,
      spentOn: '2026-01-15',
      amount: '96.00',
      category: 'management_fees',
    });
    // #then
    expect(await earnings(2026, '2026-01-31')).toMatchObject({
      shared: '96.00',
      all: { left: '1904.00', perMonth: '1904.00' },
    });
  });

  it('come with the best one first', async () => {
    // #given
    const { clusterId, propertyId, call, spend, pay, earnings } = await setUp();
    const other = await call('create_property', propertyInput(clusterId, { street: '7 Other St' }));
    await call('create_expense', {
      clusterId,
      propertyId: other.id,
      spentOn: '2026-01-02',
      amount: '10.00',
      category: 'supplies',
    });
    await pay('2026-01-01');
    await spend('2026-01-03', '100.00', 'repairs');
    // #when
    const { properties } = await earnings();
    // #then
    expect(properties.map((one: { propertyId: string }) => one.propertyId)).toEqual([propertyId, other.id]);
  });

  it('have nothing to say about a year without any money', async () => {
    const { pay, earnings } = await setUp();
    await pay('2026-01-01');
    expect(await earnings(2024)).toEqual({ year: 2024, all: null, properties: [], shared: '0.00' });
  });
});

describe('the months that count', () => {
  it.each([
    ['a whole year that is over', { year: 2025, today: TODAY, since: '2024-03-02' }, 12],
    ['this year so far', { year: 2026, today: '2026-04-02', since: '2024-03-02' }, 4],
    ['a rental that came along in the fall', { year: 2025, today: TODAY, since: '2025-09-14' }, 4],
  ])('are right for %s', (_, about, months) => {
    expect(monthsCounted(about)?.months).toBe(months);
  });

  it.each([
    ['next year', { year: 2027, today: TODAY, since: '2024-03-02' }],
    ['before there was anything', { year: 2023, today: TODAY, since: '2024-03-02' }],
    ['a rental without records', { year: 2026, today: TODAY, since: null }],
  ])('are none for %s', (_, about) => {
    expect(monthsCounted(about)).toBeNull();
  });
});

describe('time without a tenant', () => {
  const stay = (startsOn: string, lastDay: string | null, unitId: string | null = null) => ({
    unitId,
    startsOn,
    lastDay,
    rentCents: 3040_00,
  });
  const inYear = (...stays: ReturnType<typeof stay>[]) => emptyTime(stays, '2026-01-01', '2026-12-31');

  it('is the time between two tenants, at the last rent', () => {
    expect(inYear(stay('2025-01-01', '2026-03-31'), stay('2026-05-01', null))).toEqual({
      days: 30,
      cents: 3000_00,
    });
  });

  it('goes on until today when nobody moved in', () => {
    expect(emptyTime([stay('2025-01-01', '2026-06-20')], '2026-01-01', '2026-06-30').days).toBe(10);
  });

  it('is none when one lease follows another', () => {
    expect(inYear(stay('2025-01-01', '2026-03-31'), stay('2026-04-01', null)).days).toBe(0);
  });

  it('doesn’t count the time before the first lease', () => {
    expect(inYear(stay('2026-07-01', null)).days).toBe(0);
  });

  it('counts each unit by itself', () => {
    expect(inYear(stay('2025-01-01', '2026-12-21', 'a'), stay('2025-01-01', '2026-12-26', 'b')).days).toBe(
      15,
    );
  });

  it('knows that a lease for the whole place is one for every unit', () => {
    const split = [
      stay('2025-01-01', '2026-03-31'),
      stay('2026-04-01', null, 'a'),
      stay('2026-05-01', null, 'b'),
    ];
    const joined = [stay('2025-01-01', '2026-03-31', 'a'), stay('2025-01-01', '2026-03-31', 'b')];
    // #then
    expect([inYear(...split), inYear(...joined, stay('2026-04-01', null))]).toEqual([
      // Half of the old rent, for the month that B was empty.
      { days: 30, cents: 1500_00 },
      { days: 0, cents: 0 },
    ]);
  });

  it('only counts the year', () => {
    expect(inYear(stay('2024-01-01', '2025-11-30'), stay('2026-01-11', null)).days).toBe(10);
  });
});
