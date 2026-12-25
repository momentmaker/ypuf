import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { governmentRent } from '../src/server/government-rents.ts';
import { type RentQuestion, readComparables, rentCastType } from '../src/server/rentcast.ts';
import {
  compareRent,
  raiseMath,
  rangeOf,
  requestToFindRents,
  type SimilarHome,
  speedOf,
} from '../src/shared/rents.ts';
import {
  asAgent,
  asPerson,
  createUser,
  errorCode,
  errorMessage,
  leaseInput,
  NOW,
  propertyInput,
} from './support.ts';

const TODAY = '2026-12-23';
const DAY = 24 * 60 * 60 * 1000;

/** The way RentCast's documentation shows one. */
const comparable = (fields: Record<string, unknown> = {}) => ({
  id: '7306-Kingsland-Dr,-San-Antonio,-TX-78244',
  formattedAddress: '7306 Kingsland Dr, San Antonio, TX 78244',
  propertyType: 'Single Family',
  bedrooms: 3,
  bathrooms: 2,
  squareFootage: 1835,
  status: 'Inactive',
  price: 1627,
  listedDate: '2026-11-06T00:00:00.000Z',
  removedDate: '2026-11-15T00:00:00.000Z',
  daysOnMarket: 9,
  distance: 0.4359,
  correlation: 0.9873,
  ...fields,
});

const answerWith = (...prices: number[]) => ({
  rent: 1620,
  comparables: prices.map((price, i) => comparable({ price, formattedAddress: `${i + 1} Oak St, Austin` })),
});

async function setUp(asked: Record<string, unknown> = {}, lease: Record<string, unknown> = {}) {
  const sam = await createUser();
  const { clusterId } = sam;
  const call = asPerson(sam);
  const home = { bedrooms: 3, bathrooms: 2, squareFeet: 1850, ...asked };
  const { id: propertyId } = await call('create_property', propertyInput(clusterId, home));
  const { id: leaseId } = await call(
    'create_lease',
    leaseInput(propertyId, { startsOn: '2025-04-01', endsOn: '2027-03-15', rent: '2100.00', ...lease }),
  );
  const questions: RentQuestion[] = [];
  const asking = (answer: unknown = answerWith(2200, 2300, 2400, 2500, 2600), now?: Date) =>
    asPerson(sam, {
      ...(now && { now }),
      tools: {
        askRents: async (question) => {
          questions.push(question);
          if (answer instanceof Error) throw answer;
          return answer;
        },
      },
    });
  const advice = (as = call) => as('compare_rent', { leaseId, today: TODAY });
  return { sam, clusterId, propertyId, leaseId, call, asking, questions, advice };
}

describe('looking up what others ask', () => {
  it('keeps what similar homes nearby ask', async () => {
    // #given
    const { asking, advice, leaseId } = await setUp();
    // #when
    await asking()('look_up_rents', { leaseId });
    // #then
    expect((await advice()).nearby).toMatchObject({
      lookedUpOn: TODAY,
      range: { low: '2300.00', middle: '2400.00', high: '2500.00' },
      homes: [{ rent: '2200.00', isGone: true, days: 9, miles: 0.4 }, {}, {}, {}, {}],
    });
  });

  it('sends the address, kind, rooms, and size, and nobody’s name', async () => {
    const { asking, questions, leaseId } = await setUp();
    await asking()('look_up_rents', { leaseId });
    expect(questions).toEqual([
      {
        street: '100 Test Creek Dr',
        city: 'Round Rock',
        state: 'TX',
        zip: '78664',
        type: 'Single Family',
        bedrooms: 3,
        bathrooms: 2,
        squareFeet: 1850,
      },
    ]);
  });

  it('asks about the unit, not the whole building', async () => {
    // #given
    const { call, asking, questions, propertyId } = await setUp();
    const { units } = await call('set_units', {
      propertyId,
      units: [{ name: 'A', bedrooms: 2, bathrooms: 1, squareFeet: 900 }, { name: 'B' }],
    });
    const { id: leaseId } = await call(
      'create_lease',
      leaseInput(propertyId, { unitId: units[0].id, endsOn: '2027-02-28' }),
    );
    // #when
    await asking()('look_up_rents', { leaseId });
    // #then
    expect(questions).toMatchObject([{ bedrooms: 2, bathrooms: 1, squareFeet: 900 }]);
  });

  it('doesn’t ask again within 30 days', async () => {
    const { asking, questions, leaseId } = await setUp();
    await asking()('look_up_rents', { leaseId });
    const soon = asking(undefined, new Date(NOW.getTime() + 29 * DAY))('look_up_rents', { leaseId });
    expect([await errorCode(soon), questions.length]).toEqual(['conflict', 1]);
  });

  it('asks again after that, and keeps only the new answer', async () => {
    // #given
    const { asking, advice, leaseId } = await setUp();
    await asking()('look_up_rents', { leaseId });
    // #when
    const later = asking(answerWith(2700, 2700, 2700, 2700), new Date(NOW.getTime() + 31 * DAY));
    await later('look_up_rents', { leaseId });
    // #then
    expect((await advice()).nearby).toMatchObject({ lookedUpOn: '2027-01-23', range: { low: '2700.00' } });
  });

  it('asks again at once when the rental turned out to be different', async () => {
    // #given
    const { call, asking, questions, advice, leaseId, propertyId } = await setUp({ bedrooms: null });
    await asking()('look_up_rents', { leaseId });
    await call('update_property', { propertyId, bedrooms: 3 });
    const { lookup } = await advice();
    // #when
    await asking()('look_up_rents', { leaseId });
    // #then
    expect([lookup, questions.map(({ bedrooms }) => bedrooms)]).toEqual(['ready', [null, 3]]);
  });

  it('is only for a person, because each question may cost money', async () => {
    const { sam, leaseId } = await setUp();
    expect(await errorCode(asAgent(sam)('look_up_rents', { leaseId }))).toBe('forbidden');
  });

  it('says so when RentCast can’t be reached, and counts it all the same', async () => {
    const { asking, leaseId } = await setUp();
    const before = await countRequests();
    const attempt = asking(new Error('RentCast answered 500'))('look_up_rents', { leaseId });
    expect([await errorCode(attempt), (await countRequests()) - before]).toEqual(['unavailable', 1]);
  });

  it('is not there for a shop', async () => {
    const { asking, leaseId, call, propertyId } = await setUp();
    await call('update_property', { propertyId, kind: 'commercial', building: null });
    expect(await errorCode(asking()('look_up_rents', { leaseId }))).toBe('invalid_input');
  });
});

const countRequests = async () =>
  (await env.DB.prepare('SELECT count(*) AS count FROM rent_requests').first<number>('count')) ?? 0;

describe('when there is a new rent to pick', () => {
  const LAST_DAY_TOO_EARLY = '2027-03-24';
  const FIRST_DAY = '2027-03-23';

  it('starts 90 days before the lease ends', async () => {
    const [early, open] = await Promise.all([
      setUp({}, { endsOn: LAST_DAY_TOO_EARLY }),
      setUp({}, { endsOn: FIRST_DAY }),
    ]);
    const lookups = await Promise.all([early.advice(early.asking()), open.advice(open.asking())]);
    expect(lookups.map(({ lookup, lookupFrom }) => [lookup, lookupFrom])).toEqual([
      ['early', '2026-12-24'],
      ['ready', null],
    ]);
  });

  it('is refused before that, without using one up', async () => {
    const { asking, leaseId, questions } = await setUp({}, { endsOn: '2027-06-30' });
    const attempt = await errorCode(asking()('look_up_rents', { leaseId }));
    expect([attempt, questions]).toEqual(['conflict', []]);
  });

  it('works for somebody whose day started before the server’s', async () => {
    const { asking, leaseId } = await setUp({}, { endsOn: LAST_DAY_TOO_EARLY });
    expect(await errorCode(asking()('look_up_rents', { leaseId }))).toBe('no error');
  });

  it.each([
    ['from month to month', null],
    ['past its end, with nothing signed', '2026-11-30'],
  ])('is any time for a lease that goes on %s', async (_, endsOn) => {
    const { asking, advice } = await setUp({}, { endsOn });
    expect((await advice(asking())).lookup).toBe('ready');
  });

  it('is over once the lease is renewed', async () => {
    // #given
    const { call, asking, advice, leaseId, questions } = await setUp();
    await call('renew_lease', { leaseId, startsOn: '2027-03-16', endsOn: '2028-03-15' });
    // #when
    const attempt = await errorCode(asking()('look_up_rents', { leaseId }));
    // #then
    expect([(await advice(asking())).lookup, attempt, questions]).toEqual(['none', 'conflict', []]);
  });

  it('is over once they moved out', async () => {
    // #given
    const { call, asking, advice, leaseId } = await setUp();
    await call('end_lease', { leaseId, movedOutOn: '2026-12-20' });
    // #when
    const attempt = await errorCode(asking()('look_up_rents', { leaseId }));
    // #then
    expect([(await advice(asking())).lookup, attempt]).toEqual(['none', 'conflict']);
  });
});

describe('what an owner can ask their own AI instead', () => {
  it('says enough for one that isn’t connected', async () => {
    const { advice } = await setUp();
    expect(requestToFindRents(await advice())).toMatch(
      /^My rental at 100 Test Creek Dr, Round Rock, TX 78664 has 3 bedrooms, 2 bathrooms, and 1,850 square feet, and rents for \$2,100 a month\. The lease ends March 15, 2027\. /,
    );
  });

  it('leaves out what nobody filled in', async () => {
    const { advice } = await setUp({ bedrooms: null, bathrooms: null, squareFeet: null }, { endsOn: null });
    expect(requestToFindRents(await advice())).toMatch(
      /^My rental at 100 Test Creek Dr, Round Rock, TX 78664 rents for \$2,100 a month\. Check ypuf/,
    );
  });
});

describe('the bill that never comes', () => {
  const only = (limit: string) => ({ RENT_LOOKUPS_PER_MONTH: limit }) as never;

  const fill = async (count: number, daysAgo: number) => {
    const askedAt = new Date(NOW.getTime() - daysAgo * DAY).toISOString();
    await env.DB.batch(
      Array.from({ length: count }, () =>
        env.DB.prepare('INSERT INTO rent_requests (id, asked_at) VALUES (?, ?)').bind(
          crypto.randomUUID(),
          askedAt,
        ),
      ),
    );
  };

  const attempt = async (limit: string) => {
    const { sam, leaseId } = await setUp();
    const call = asPerson(sam, { vars: only(limit), tools: { askRents: async () => answerWith(2200) } });
    return { call, leaseId, result: errorCode(call('look_up_rents', { leaseId })) };
  };

  it('is why everyone together only gets so many in any 31 days', async () => {
    await env.DB.prepare('DELETE FROM rent_requests').run();
    await fill(3, 30);
    expect([await (await attempt('4')).result, await (await attempt('4')).result]).toEqual([
      'no error',
      'limit_reached',
    ]);
  });

  it('counts by days and not by months, because their month starts on another day', async () => {
    await env.DB.prepare('DELETE FROM rent_requests').run();
    await fill(3, 32);
    expect(await (await attempt('1')).result).toBe('no error');
  });

  it('is why one person can’t use up everybody’s', async () => {
    // #given
    await env.DB.prepare('DELETE FROM rent_requests').run();
    const { sam, leaseId } = await setUp();
    await fill(15, 1);
    await env.DB.prepare('UPDATE rent_requests SET user_id = ?').bind(sam.id).run();
    // #when
    const call = asPerson(sam, { vars: only('45'), tools: { askRents: async () => answerWith(2200) } });
    // #then
    expect(await errorMessage(call('look_up_rents', { leaseId }))).toMatch(/for now/);
  });

  it('is said before anyone taps', async () => {
    await env.DB.prepare('DELETE FROM rent_requests').run();
    const { call, leaseId } = await attempt('0');
    expect((await call('compare_rent', { leaseId })).lookup).toBe('used_up');
  });
});

describe('what to think about before a new rent', () => {
  it('says since when the rent is what it is, through renewals', async () => {
    // #given
    const { call, leaseId } = await setUp();
    const same = await call('renew_lease', { leaseId, startsOn: '2026-04-01', endsOn: '2027-03-31' });
    // #then
    const { since, lastRaise } = await call('compare_rent', { leaseId: same.id, today: TODAY });
    expect([since, lastRaise]).toEqual(['2025-04-01', null]);
  });

  it('says when it last went up, and from what', async () => {
    // #given
    const { call, leaseId } = await setUp();
    const raised = await call('renew_lease', {
      leaseId,
      startsOn: '2026-04-01',
      endsOn: '2027-03-31',
      rent: '2200.00',
    });
    // #then
    expect(await call('compare_rent', { leaseId: raised.id, today: TODAY })).toMatchObject({
      rent: '2200.00',
      since: '2026-04-01',
      lastRaise: { on: '2026-04-01', before: '2100.00' },
    });
  });

  it('says how much the bills went up a month', async () => {
    // #given
    const { sam, propertyId, advice } = await setUp();
    const on = (day: string) => asPerson(sam, { now: new Date(`${day}T18:00:00Z`) });
    const insurance = { propertyId, category: 'insurance', everyMonths: 12 };
    await on('2026-01-10')('create_expense', {
      clusterId: sam.clusterId,
      propertyId,
      category: 'insurance',
      spentOn: '2026-01-10',
      amount: '1800.00',
    });
    await on('2026-12-01')('create_bill', {
      ...insurance,
      title: 'Insurance',
      dueOn: '2027-01-11',
      amount: '2400.00',
    });
    // #then
    expect((await advice()).billsUpPerMonth).toBe('50.00');
  });

  it('comes with the government’s number for the ZIP code', async () => {
    expect((await (await setUp()).advice()).government).toEqual({ rent: '2270.00', bedrooms: 3, year: 2026 });
  });

  it.each([
    [{ bedrooms: null }, null],
    [{ zip: '00000' }, null],
  ])('leaves that out when nobody knows it: %o', async (asked, expected) => {
    expect((await (await setUp(asked)).advice()).government).toEqual(expected);
  });

  it('is there without a key, too, and says that nobody can look', async () => {
    const { sam, leaseId } = await setUp();
    const call = asPerson(sam, { tools: { askRents: null } });
    expect(await call('compare_rent', { leaseId })).toMatchObject({ lookup: 'off', nearby: null });
  });
});

describe('RentCast’s answer', () => {
  it('leaves out the rental itself however it’s written, and what makes no sense', () => {
    const answer = {
      comparables: [
        comparable({ formattedAddress: '100 Test Creek Dr, Round Rock, TX 78664' }),
        comparable({ formattedAddress: '100 Test Creek Dr, Unit A, Round Rock, TX 78664' }),
        comparable({ price: null }),
        'a surprise',
        comparable(),
      ],
    };
    expect(readComparables(answer, '100 Test Creek Drive', TODAY)).toHaveLength(1);
  });

  it('counts the days of one that is still up until today', () => {
    const open = comparable({ status: 'Active', removedDate: null, listedDate: '2026-10-24T00:00:00.000Z' });
    expect(readComparables({ comparables: [open] }, 'x', TODAY)).toMatchObject([{ days: 60, isGone: false }]);
  });

  it.each([
    ['2025-12-23T00:00:00.000Z', 365],
    ['2025-12-22T00:00:00.000Z', null],
    ['2024-06-26T00:00:00.000Z', null],
  ])('doesn’t count the days of an ad that never comes down, from %s', (listedDate, days) => {
    const open = comparable({ status: 'Active', removedDate: null, listedDate });
    expect(readComparables({ comparables: [open] }, 'x', TODAY)).toMatchObject([{ rent: '1627.00', days }]);
  });

  it('knows what they call each kind of home', () => {
    expect([
      rentCastType('duplex', 'multi_family'),
      rentCastType(null, 'single_family'),
      rentCastType(null, 'land'),
    ]).toEqual(['Multi-Family', 'Single Family', null]);
  });
});

describe('the range', () => {
  const home = (rent: number, bedrooms: number | null = 3) =>
    ({ rent: `${rent}.00`, bedrooms }) as SimilarHome;

  it('is the middle half, so that one palace doesn’t count', () => {
    const homes = [2000, 2100, 2200, 2300, 9000].map((rent) => home(rent));
    expect(rangeOf(homes, 3)).toEqual({ low: '2100.00', middle: '2200.00', high: '2300.00' });
  });

  it('goes by homes with as many bedrooms, when there are enough', () => {
    const homes = [...[2000, 2000, 2000, 2000].map((rent) => home(rent)), home(4000, 5), home(4100, 5)];
    expect(rangeOf(homes, 3)).toEqual({ low: '2000.00', middle: '2000.00', high: '2000.00' });
  });

  it('isn’t there for too few homes', () => {
    expect(rangeOf([home(2000), home(2100), home(2200)], 3)).toBeNull();
  });

  it.each([
    ['1999.00', 'below'],
    ['2000.00', 'inside'],
    ['2500.01', 'above'],
  ])('says where %s is', (rent, verdict) => {
    expect(compareRent(rent, { low: '2000.00', middle: '2250.00', high: '2500.00' })).toBe(verdict);
  });
});

describe('how fast they went', () => {
  const home = (rent: number, days: number, isGone = true) =>
    ({ rent: `${rent}.00`, days, isGone }) as SimilarHome;

  it('says what the quick ones asked, and the slow ones', () => {
    const homes = [home(2200, 5), home(2300, 20), home(2700, 60, false), home(2900, 43), home(2500, 30)];
    expect(speedOf(homes)).toEqual({ fast: '2250.00', slow: '2800.00' });
  });

  it('says nothing when the price wasn’t why', () => {
    expect(speedOf([home(2900, 5), home(2900, 6), home(2200, 60), home(2200, 70)])).toBeNull();
  });

  it('says nothing about a single home', () => {
    expect(speedOf([home(2200, 5), home(2700, 60), home(2900, 70)])).toBeNull();
  });
});

describe('what a raise does', () => {
  it('is worth less than one empty month for a long time', () => {
    expect(raiseMath('2100.00', '2175.00')).toEqual({
      perMonth: '75.00',
      perYear: '900.00',
      percent: 3.6,
      monthsToEarnBack: 28,
    });
  });

  it('has nothing to earn back when the rent goes down', () => {
    expect(raiseMath('2100.00', '2000.00')).toMatchObject({ perMonth: '-100.00', monthsToEarnBack: null });
  });
});

describe('the government’s number', () => {
  const area = { year: 2026, rents: { '78664': [1420, 1510, 1790, 2270, 2670] } };

  it('adds 15% for each bedroom after the fourth', () => {
    expect(governmentRent(area, '78664', 5)?.rent).toBe('3071.00');
  });

  it('is nothing when the file isn’t there', () => {
    expect(governmentRent(null, '78664', 3)).toBeNull();
  });
});
