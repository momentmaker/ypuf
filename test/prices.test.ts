import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { asAgent, asPerson, createUser, errorCode, propertyInput, type TestUser } from './support.ts';

const LAST_MONTH = '2026-11-12';

let areas = 0;

/** A part of the country no other test uses, because the price book looks across accounts. */
function newArea(): string {
  areas += 1;
  return String(300 + areas);
}

interface Paid {
  cost: string;
  job?: string;
  doneOn?: string;
}

/** A landlord in the area who had this work done. */
async function landlord(area: string, paid: Paid[], { isSharing = true } = {}): Promise<TestUser> {
  const user = await createUser('Neighbor');
  const call = asPerson(user);
  const property = await call('create_property', propertyInput(user.clusterId, { zip: `${area}64` }));
  for (const { cost, job = 'water_heater_new', doneOn = LAST_MONTH } of paid) {
    const repair = await call('create_repair', { propertyId: property.id, title: 'Work', job });
    await call('finish_repair', { repairId: repair.id, doneOn, cost });
  }
  if (isSharing) await call('set_price_sharing', { isSharing: true });
  return user;
}

const landlords = (area: string, ...costs: string[]) =>
  Promise.all(costs.map((cost) => landlord(area, [{ cost }])));

async function lookUp(area: string, extra: Record<string, unknown> = {}, asker?: TestUser) {
  const call = asPerson(asker ?? (await createUser('Asker')));
  return call('look_up_price', { job: 'water_heater_new', zip: `${area}99`, ...extra });
}

describe('the price book', () => {
  it('gives the middle half of what landlords in the area paid', async () => {
    // #given
    const area = newArea();
    await landlords(area, '1400.00', '1600.00', '1800.00', '2000.00', '5000.00');

    // #when
    const answer = await lookUp(area);

    // #then
    expect(answer).toEqual({
      job: 'water_heater_new',
      area,
      range: { low: '1600.00', typical: '1800.00', high: '2000.00' },
      verdict: null,
    });
  });

  it.each([
    ['1000.00', 'low'],
    ['1600.00', 'fair'],
    ['1950.00', 'fair'],
    ['2600.00', 'high'],
  ])('calls a quote of %s %s', async (quote, verdict) => {
    // #given
    const area = newArea();
    await landlords(area, '1400.00', '1600.00', '1800.00', '2000.00', '5000.00');

    // #when
    const answer = await lookUp(area, { quote });

    // #then
    expect(answer.verdict).toBe(verdict);
  });
});

describe('what nobody can learn from the price book', () => {
  it('is any number that stands for fewer than five landlords', async () => {
    // #given
    const area = newArea();
    await landlords(area, '1400.00', '1600.00', '1800.00', '2000.00');

    // #when
    const answer = await lookUp(area, { quote: '1500.00' });

    // #then
    expect(answer).toMatchObject({ range: null, verdict: null });
  });

  it('is what one landlord paid, however many jobs they had done', async () => {
    // #given
    const area = newArea();
    await landlords(area, '1400.00', '1600.00', '1800.00');
    const busy = Array.from({ length: 6 }, () => ({ cost: '9000.00' }));
    await landlord(area, busy);
    const alone = await lookUp(area);

    // #when
    await landlords(area, '2000.00');

    // #then
    expect(alone.range).toBeNull();
    expect((await lookUp(area)).range.typical).toBe('1800.00');
  });

  it('is what four others paid, by adding your own as the fifth', async () => {
    // #given
    const area = newArea();
    const [asker] = await landlords(area, '1.00', '1600.00', '1800.00', '2000.00', '2200.00');

    // #when
    const answer = await lookUp(area, {}, asker);

    // #then
    expect(answer.range).toBeNull();
  });

  it('is the exact amount of anyone’s bill', async () => {
    // #given
    const area = newArea();
    await landlords(area, '1403.17', '1611.42', '1789.93', '2013.08', '2204.61');

    // #when
    const { range } = await lookUp(area);

    // #then
    expect(range).toEqual({ low: '1600.00', typical: '1800.00', high: '2000.00' });
  });

  it('is that someone had work done this month', async () => {
    // #given
    const area = newArea();
    await landlords(area, '1400.00', '1600.00', '1800.00', '2000.00');

    // #when
    await landlord(area, [{ cost: '2200.00', doneOn: '2026-12-02' }]);

    // #then
    expect((await lookUp(area)).range).toBeNull();
  });

  it('is anything about landlords who never agreed to share', async () => {
    // #given
    const area = newArea();
    await landlords(area, '1400.00', '1600.00', '1800.00', '2000.00');

    // #when
    await landlord(area, [{ cost: '2200.00' }], { isSharing: false });

    // #then
    expect((await lookUp(area)).range).toBeNull();
  });

  it('is anything about someone who stopped sharing, from that moment on', async () => {
    // #given
    const area = newArea();
    const [first] = await landlords(area, '1400.00', '1600.00', '1800.00', '2000.00', '2200.00');
    if (!first) throw new Error('There should be five landlords');
    const before = await lookUp(area);

    // #when
    await asPerson(first)('set_price_sharing', { isSharing: false });

    // #then
    expect([before.range === null, (await lookUp(area)).range === null]).toEqual([false, true]);
  });

  it('is who shares, because it stores only that an account agreed', async () => {
    const { results } = await env.DB.prepare("SELECT name FROM pragma_table_info('price_sharers')").all();
    expect(results.map(({ name }) => name)).toEqual(['user_id', 'created_at']);
  });
});

describe('what counts', () => {
  it('leaves out other kinds of work, other areas, and what is over two years old', async () => {
    // #given
    const area = newArea();
    await landlords(area, '1400.00', '1600.00', '1800.00', '2000.00');

    // #when
    await landlord(area, [
      { cost: '100.00', job: 'toilet' },
      { cost: '100.00', doneOn: '2024-11-30' },
    ]);
    await landlord(newArea(), [{ cost: '100.00' }]);

    // #then
    expect((await lookUp(area)).range).toBeNull();
  });
});

describe('sharing prices', () => {
  it('starts off, and only a person can turn it on', async () => {
    // #given
    const sam = await createUser();
    const before = (await asPerson(sam)('get_account')).isSharingPrices;

    // #when
    const byAgent = await errorCode(asAgent(sam)('set_price_sharing', { isSharing: true }));
    await asPerson(sam)('set_price_sharing', { isSharing: true });

    // #then
    expect([before, byAgent, (await asPerson(sam)('get_account')).isSharingPrices]).toEqual([
      false,
      'forbidden',
      true,
    ]);
  });
});
