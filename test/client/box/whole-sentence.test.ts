import { describe, expect, it } from 'vitest';
import type { Books } from '../../../src/client/box/heard.ts';
import type { Place } from '../../../src/client/box/named.ts';
import { understand } from '../../../src/client/box/understand.ts';
import type { Lease } from '../../../src/shared/records.ts';

const TODAY = '2026-12-26';
const place = (propertyId: string, name: string, units: string[] = []): Place => ({
  propertyId,
  clusterId: 'c',
  name,
  street: name,
  units: units.map((unit) => ({ id: `${propertyId}-${unit}`, name: unit })),
});
const lease = (id: string, name: string, propertyId: string, unitId: string | null): Lease =>
  ({
    id,
    clusterId: 'c',
    propertyId,
    unitId,
    place: propertyId,
    tenants: [{ name, email: null, phone: null }],
    startsOn: '2026-01-01',
    leftOn: null,
    movedOutOn: null,
    renewedOn: null,
    renewedById: null,
    rent: '1450',
    balance: '1450',
    isLate: true,
    deposit: '1450',
  }) as Lease;
const BOOKS: Books = {
  today: TODAY,
  places: [place('fourth', 'Fourth Street', ['A', 'B']), place('cedar', 'Cedar townhouse')],
  leases: [
    lease('marcus', 'Marcus Bell', 'fourth', 'fourth-A'),
    lease('priya', 'Priya Shah', 'fourth', 'fourth-B'),
    lease('elena', 'Elena Cruz', 'cedar', null),
  ],
  bills: [],
  past: [],
  names: [],
};

/** What else somebody may say in the same breath. */
const MORE = [
  ' and will pay the rest Friday',
  '. Will pay the rest Friday',
  ', will pay the rest next week',
  ' but still owes 50',
  ', still owes 50',
  ' and 50 more is coming',
  ' and gave notice',
  ', gave notice yesterday',
  ' and is moving out January 15',
  ' and moved out',
  ' and the sink leaks',
  '. The sink leaks',
  ' for water',
  ' for the plumber',
  ' to fix the sink',
  ' to the wrong account',
  ' to Priya',
  ' for Priya',
  ' and Priya paid 700',
  ' not 1500',
  ' instead of 1500',
  ' or 1500',
  ' minus 50',
  ' in quarters, 3 keys',
  ', check bounced',
  ', wants a receipt',
  ', needs a new lock',
  ', says the heat is out',
  ' after 3 reminders',
  ' twice',
  ' in 2 parts',
  ' every month',
  ' due Friday',
  ' if I fix the sink',
  ' as a deposit',
  ' before moving out',
  ' at Home Depot',
  ' on 5 different days',
  ', left the keys',
  '，还欠 50',
];

const readings = (words: string) => understand(words, BOOKS);

const PAYMENTS = [
  'Marcus paid 1450',
  '1450 from Marcus',
  'got 1450 from Marcus',
  'Marcus just paid me 1450',
  'Marcus 付了 1450',
  'Unit A paid 1450',
];
const together = (starts: string[]) => starts.flatMap((start) => MORE.map((more) => `${start}${more}`));

describe('a payment with something else in the same breath', () => {
  it.each(together(PAYMENTS))('is that payment or nothing at all: %s', (words) => {
    const found = readings(words).map(({ change, kind }) => change ?? kind);
    const same = { as: 'rent', leaseId: 'marcus', amount: '1450', paidOn: TODAY };
    expect(found).toEqual(found.map(() => expect.objectContaining(same)));
  });
});

describe('a move with something else in the same breath', () => {
  it.each(together(['Elena moved out', 'Elena left', 'Elena has moved out']))(
    'is that move or nothing at all: %s',
    (words) => {
      const found = readings(words).map(({ change, kind }) => change ?? kind);
      const same = { as: 'moved out', leaseId: 'elena', movedOutOn: TODAY };
      expect(found).toEqual(found.map(() => expect.objectContaining(same)));
    },
  );
});

describe('money to a tenant with something else in the same breath', () => {
  it.each(together(['paid Marcus 50', 'paid 50 to Marcus', 'Venmoed Marcus 50']))(
    'is never their rent: %s',
    (words) => {
      expect(readings(words).map(({ kind }) => kind)).not.toContain('rent');
    },
  );
});

const COSTS = ['84.12 Home Depot, Cedar', 'paid the plumber 240.50, Cedar', 'spent 33.10 on keys for Cedar'];

describe('a cost with something else in the same breath', () => {
  it.each(together(COSTS))('is never rent, a move, or another price: %s', (words) => {
    const price = /\d+\.\d+/.exec(words)?.[0];
    const found = readings(words).filter(({ kind }) => kind !== 'repair');
    const prices = found.flatMap(({ draft, change }) =>
      draft ? [draft.amount] : change && 'amount' in change ? [change.amount] : [],
    );
    expect([found.filter(({ kind }) => kind === 'rent' || kind === 'moved out'), prices]).toEqual([
      [],
      prices.map(() => price),
    ]);
  });
});

describe('a repair with something else in the same breath', () => {
  it.each(together(['The sink leaks at Cedar', 'Elena says the sink leaks']))(
    'is never rent or a move: %s',
    (words) => {
      const kinds = readings(words).map(({ kind }) => kind);
      expect(kinds.filter((kind) => kind === 'rent' || kind === 'moved out')).toEqual([]);
    },
  );
});

/** The same words in another order, or with one that changes what it is. */
describe('who paid whom', () => {
  it.each([
    'Marcus paid 1450',
    'Marcus paid me 1450 yesterday',
    'yesterday Marcus paid 1450',
    '1450 Marcus',
    'Marcus rent 1450',
    'rent Marcus 1450',
    'rent from Marcus 1450',
    'rent came in from Marcus, 1450',
    'received 1450 from Marcus today',
    'Marcus paid December’s rent 1450',
    'Marcus paid last month’s rent 1450',
    'Marcus paid the January 2027 rent, 1450',
    'Marcus Bell paid 1450 by Zelle',
    'Deposited 1450, Unit A',
    'Unit A paid 1450',
    'Marcus 交了12月房租 1450',
    'Marcus 付了12月的房租 1450',
    '收到 Marcus 1450',
  ])('is rent from the tenant: %s', (words) => {
    const { change, kind } = understand(words, BOOKS)[0] ?? {};
    expect([kind, change]).toEqual(['rent', expect.objectContaining({ leaseId: 'marcus', amount: '1450' })]);
  });

  it.each([
    'paid Marcus 50',
    'paid 50 Marcus',
    'paid back Marcus 50',
    'paid Marcus back 50',
    'paid 50.25 to Marcus for mowing',
    'I gave Marcus 50 back',
    'Venmoed Marcus 50 for paint',
    '付给 Marcus 50',
  ])('is money to the tenant: %s', (words) => {
    const { kind, change } = understand(words, BOOKS, { purpose: { name: '', category: 'other' } })[0] ?? {};
    expect([kind, change]).toEqual([
      'expense',
      expect.objectContaining({ draft: expect.objectContaining({ vendor: 'Marcus Bell' }) }),
    ]);
  });

  it.each([
    'Marcus paid part of the rent',
    'Marcus paid some',
    'Marcus paid rent partially',
    'Marcus paid late fee',
    'Marcus pays 745 Friday',
    'Unit A pays 745 Friday',
    'Unit A paid me 50 for the key',
    'Marcus reimbursed me 50',
    'received 1450 from Bob',
    'received insurance check 900 Cedar',
    'insurance paid me 5000 for the roof',
    'Marcus’s balance is 745',
    'Marcus balance 745',
    'Marcus remaining 745',
    'Marcus’s rent is 1450',
    'Marcus will bring 1450 Friday',
    'Marcus can pay 1450 January 5',
    'Marcus says he paid 1450',
    'Marcus asked for 50',
    'sent Marcus notice',
    'Sent Marcus a 30 day notice',
    'gave Marcus notice',
  ])('is neither: %s', (words) => {
    expect(understand(words, BOOKS)).toEqual([]);
  });
});

describe('a move of only one of them', () => {
  const both = {
    ...lease('both', 'Dana Ruiz', 'cedar', null),
    tenants: ['Dana Ruiz', 'Lee Ruiz'].map((name) => ({ name, email: null, phone: null })),
  };
  const books = { ...BOOKS, leases: [both] };

  it.each(['Lee moved out', 'Dana gave notice, leaving January 31'])('ends no lease: %s', (words) => {
    expect(understand(words, books)).toEqual([]);
  });

  it.each(['Dana and Lee moved out', 'Ruiz moved out', 'Cedar moved out'])(
    'is for everybody: %s',
    (words) => {
      expect(understand(words, books).map(({ kind }) => kind)).toEqual(['moved out']);
    },
  );
});

describe('when somebody goes', () => {
  it.each([
    ['Elena gave notice on 12/20, leaving January 31', '2027-01-31'],
    ['Elena gave notice Monday, leaving January 31', '2027-01-31'],
    ['Elena gave notice yesterday and is moving out on January 31', '2027-01-31'],
    ['Elena gave notice, out by January 31', '2027-01-31'],
    ['on January 31 Elena moves out', '2027-01-31'],
    ['Elena 要搬走 1月31日', '2027-01-31'],
  ])('is the day in %s', (words, movedOutOn) => {
    expect(understand(words, BOOKS).map(({ change }) => change)).toEqual([
      expect.objectContaining({ as: 'moved out', leaseId: 'elena', movedOutOn }),
    ]);
  });

  it.each([
    'Elena gave notice Monday',
    'Elena plans to be gone',
    'Elena will be gone',
    'Elena is going to be gone',
    'Elena 要退租',
    'Elena 打算退租',
  ])('is asked for after %s', (words) => {
    const [reading] = understand(words, BOOKS);
    expect([reading?.title, reading?.asks, reading?.change]).toEqual([
      'Elena Cruz will move out',
      ['day'],
      null,
    ]);
  });
});
