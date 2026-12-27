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

const PAYMENTS = ['Marcus paid 1450', '1450 from Marcus', 'got 1450 from Marcus', 'Marcus just paid me 1450'];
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
