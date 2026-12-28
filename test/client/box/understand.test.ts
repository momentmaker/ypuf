import { afterEach, describe, expect, it } from 'vitest';
import type { Books, Picked } from '../../../src/client/box/heard.ts';
import type { Place } from '../../../src/client/box/named.ts';
import { type Reading, understand } from '../../../src/client/box/understand.ts';
import type { Bill, Expense, ExpenseName, Lease } from '../../../src/shared/records.ts';
import { speak } from '../../../src/shared/translate.ts';
import { zh } from '../../../src/shared/zh.ts';

const TODAY = '2026-12-26';

const place = (propertyId: string, name: string, street: string, units: string[] = []): Place => ({
  propertyId,
  clusterId: 'c',
  name,
  street,
  units: units.map((unit) => ({ id: `${propertyId}-${unit}`, name: unit })),
});
const FOURTH = place('fourth', 'Fourth Street', '1204 Fourth Street', ['A', 'B', 'D']);
const CEDAR = place('cedar', 'Cedar townhouse', '88 Cedar Bend');
const OAKLINE = place('oakline', 'Oakline house', '410 Oakline Drive');

const lease = (id: string, names: string[], { place: at = '', ...more }: Partial<Lease>): Lease =>
  ({
    id,
    clusterId: 'c',
    tenants: names.map((name) => ({ name, email: null, phone: null })),
    propertyId: 'fourth',
    unitId: null,
    place: at,
    startsOn: '2026-01-01',
    leftOn: null,
    movedOutOn: null,
    renewedOn: null,
    renewedById: null,
    renewsId: null,
    rent: '1450',
    firstRent: null,
    lastRent: null,
    balance: '0',
    isLate: false,
    deposit: '1450',
    ...more,
  }) as Lease;
const MARCUS = lease('marcus', ['Marcus Bell'], {
  unitId: 'fourth-A',
  place: 'Fourth Street, Unit A',
  balance: '1450',
  isLate: true,
});
const PRIYA = lease('priya', ['Priya Shah'], {
  unitId: 'fourth-B',
  place: 'Fourth Street, Unit B',
  rent: '1395',
  balance: '745',
  tenants: [{ name: 'Priya Shah', email: 'priya@example.com', phone: '512-555-0110' }],
});
const ELENA = lease('elena', ['Elena Cruz'], { unitId: 'fourth-D', place: 'Fourth Street, Unit D' });
const DANA = lease('dana', ['Dana Ruiz', 'Lee Ruiz'], { propertyId: 'oakline', place: 'Oakline house' });

const expense = (vendor: string, more: Partial<Expense>): Expense =>
  ({ clusterId: 'c', vendor, name: null, propertyId: null, category: 'supplies', ...more }) as Expense;
const bill = (id: string, title: string, more: Partial<Bill> = {}): Bill =>
  ({
    id,
    clusterId: 'c',
    title,
    vendor: null,
    propertyId: 'oakline',
    amount: '320',
    estimate: null,
    dueOn: '2027-01-03',
    everyMonths: 1,
    expenseId: null,
    loan: null,
    ...more,
  }) as Bill;

const BOOKS: Books = {
  today: TODAY,
  places: [FOURTH, CEDAR, OAKLINE],
  leases: [MARCUS, PRIYA, ELENA, DANA],
  bills: [bill('hoa', 'HOA dues'), bill('water', 'Water', { propertyId: 'fourth', amount: null })],
  past: [expense('Home Depot', { name: 'Hardware' }), expense('Lone Star Mowing', { name: 'Yard guy' })],
  names: [
    { name: 'Hardware', category: 'supplies', clusterId: 'c' } as Books['names'][number],
    { name: 'Yard guy', category: 'cleaning_maintenance', clusterId: 'c' } as Books['names'][number],
  ] satisfies (ExpenseName & { clusterId: string })[],
};
const read = (words: string, picked: Picked = {}, books: Partial<Books> = {}): Reading[] =>
  understand(words, { ...BOOKS, ...books }, picked);
const first = (words: string, picked?: Picked, books?: Partial<Books>): Reading => {
  const [reading] = read(words, picked, books);
  if (!reading) throw new Error(`Nothing understood in “${words}”`);
  return reading;
};
const IN_CEDAR = { clusterId: 'c', propertyId: 'cedar', unitId: null };

describe('rent in the box', () => {
  it.each([
    ['Marcus paid 1450', { leaseId: 'marcus', amount: '1450', paidOn: TODAY, note: null }],
    ['Marcus paid', { leaseId: 'marcus', amount: '1450' }],
    ['Marcus 1450', { leaseId: 'marcus', amount: '1450' }],
    ['got 1450 from Marcus', { leaseId: 'marcus', amount: '1450' }],
    ['rent from Marcus', { leaseId: 'marcus', amount: '1450' }],
    [
      'Priya paid 400 yesterday by Zelle',
      { leaseId: 'priya', amount: '400', paidOn: '2026-12-25', note: 'Zelle' },
    ],
    ['Marcus paid 1450 check 1042', { leaseId: 'marcus', amount: '1450', note: 'check 1042' }],
    ['Elena paid', { leaseId: 'elena', amount: '1450' }],
    ['Unit B paid 745', { leaseId: 'priya', amount: '745' }],
    ['Oakline rent 1450', { leaseId: 'dana', amount: '1450' }],
    ['rent came in from Marcus', { leaseId: 'marcus', amount: '1450' }],
    ['Priya paid her late fee, 50', { leaseId: 'priya', amount: '50' }],
    ['January 2027 rent Marcus 1450', { leaseId: 'marcus', amount: '1450' }],
    ['Marcus paid by check 1200', { leaseId: 'marcus', amount: '1200', note: 'check' }],
    ['Marcus paid rent due 12/1, 1450', { leaseId: 'marcus', amount: '1450', paidOn: TODAY }],
    ['Marcus paid January rent early', { leaseId: 'marcus', amount: '1450' }],
    ['Marcus 付了 1450', { leaseId: 'marcus', amount: '1450' }],
    ['昨天收到 Marcus 房租 1450', { leaseId: 'marcus', amount: '1450', paidOn: '2026-12-25' }],
  ])('understands %s', (words, change) => {
    expect(first(words).change).toMatchObject({ as: 'rent', ...change });
  });

  it('says who, how much, and what stays open', () => {
    const { title, about } = first('Priya paid 400 yesterday');
    expect([title, about]).toEqual([
      'Rent from Priya Shah, $400.00',
      'Fourth Street, Unit B, yesterday. $345.00 stays open.',
    ]);
  });

  it.each([
    ['Priya paid 745', 'Then nothing is open.'],
    ['Priya paid 1000', 'Then they’re $255.00 ahead.'],
  ])('says what follows from %s', (words, after) => {
    expect(first(words).about).toContain(after);
  });

  it('gives both tenants with the same first name, the late one first', () => {
    const other = lease('other', ['Marcus Lee'], { propertyId: 'cedar', place: 'Cedar townhouse' });
    const readings = read('Marcus paid 1450', {}, { leases: [other, MARCUS] });
    expect(readings.map(({ title }) => title)).toEqual([
      'Rent from Marcus Bell, $1,450.00',
      'Rent from Marcus Lee, $1,450.00',
    ]);
  });

  it('knows the whole name, also when somebody else has a part of it', () => {
    const left = lease('left', ['Marcus Lee'], { leftOn: '2024-06-01', propertyId: 'cedar' });
    expect(read('Marcus Bell paid 1450', {}, { leases: [MARCUS, left] }).map(({ change }) => change)).toEqual(
      [expect.objectContaining({ leaseId: 'marcus' })],
    );
  });

  it('takes the lease that runs, and not the renewal that starts later', () => {
    const renewal = { ...MARCUS, id: 'renewal', startsOn: '2027-02-01' };
    const running = { ...MARCUS, renewedOn: '2027-02-01', renewedById: 'renewal' };
    const readings = read('Marcus paid 1450', {}, { leases: [renewal, running] });
    expect(readings.map(({ change }) => change)).toEqual([expect.objectContaining({ leaseId: 'marcus' })]);
  });

  it.each(['paid 50 to Marcus for mowing', 'Venmoed Marcus 50', 'zelled Marcus 50 for mowing'])(
    'knows that the owner paid: %s',
    (words) => {
      expect(first(words).kind).toBe('expense');
    },
  );

  it('asks for the day when the words only say which rent it was', () => {
    expect(first('Marcus paid January 1 rent 1450').asks).toEqual(['day']);
  });

  it('is found for a tenant called Will', () => {
    const will = lease('will', ['Will Adams'], { place: 'Cedar townhouse', propertyId: 'cedar' });
    expect(first('Will paid 1450', {}, { leases: [will] }).change).toMatchObject({ leaseId: 'will' });
  });

  it('can be for either of two things that the same person rents', () => {
    const garage = { ...MARCUS, id: 'garage', unitId: 'fourth-D', place: 'Fourth Street, Garage' };
    expect(read('Marcus paid 200', {}, { leases: [MARCUS, garage] })).toHaveLength(2);
  });

  it('gives everybody in the building', () => {
    const four = ['A', 'B', 'C', 'D', 'E'].map((unit) =>
      lease(unit, [`Tenant ${unit}`], {
        unitId: `big-${unit}`,
        propertyId: 'big',
        place: `Big Oak, Unit ${unit}`,
      }),
    );
    const big = place('big', 'Big Oak', '1 Big Oak', ['A', 'B', 'C', 'D', 'E']);
    expect(read('Big Oak paid 1450', {}, { leases: four, places: [big, CEDAR] })).toHaveLength(5);
  });

  it('asks for the day when it was some time last week', () => {
    const { asks, change } = first('Marcus paid 1450 last week');
    expect([asks, change]).toEqual([['day'], null]);
  });

  it('takes the day that the owner picks for it', () => {
    expect(first('Marcus paid 1450 last week', { on: '2026-12-18' }).change).toMatchObject({
      amount: '1450',
      paidOn: '2026-12-18',
    });
  });

  it('knows when the owner paid a tenant', () => {
    const readings = read('paid Marcus 50 for mowing, Cedar');
    expect(readings.map(({ change }) => change)).toEqual([
      expect.objectContaining({ as: 'expense', draft: expect.objectContaining({ vendor: 'Marcus Bell' }) }),
    ]);
  });
});

describe('somebody who moves', () => {
  it.each([
    ['Elena moved out', '2026-12-26'],
    ['Elena moved out yesterday', '2026-12-25'],
    ['Elena left on the 20th', '2026-12-20'],
    ['Elena is moving out January 15', '2027-01-15'],
    ['Elena leaves on the 31st', '2026-12-31'],
    ['Elena gave notice, leaving January 31', '2027-01-31'],
    ['Unit D moved out', '2026-12-26'],
    ['Elena 昨天搬走了', '2026-12-25'],
    ['Elena 1月15日搬走', '2027-01-15'],
  ])('understands %s', (words, movedOutOn) => {
    expect(first(words).change).toEqual({
      as: 'moved out',
      leaseId: 'elena',
      movedOutOn,
      before: { movedOutOn: null, lastRent: null },
    });
  });

  it('was a few days ago', () => {
    expect(first('Elena moved out 3 days ago').change).toMatchObject({ movedOutOn: '2026-12-23' });
  });

  it('asks for the day when it was some time last week', () => {
    expect(first('Elena moved out last week').asks).toEqual(['day']);
  });

  it.each(['Elena is moving out', 'Elena gave notice', 'Elena gave her 30 days notice'])(
    'asks for the day when it is still to come: %s',
    (words) => {
      const { asks, change } = first(words);
      expect([asks, change]).toEqual([['day'], null]);
    },
  );

  it.each(['Elena gave notice yesterday', 'Elena gave 30 days notice today'])(
    'isn’t the day that somebody said so: %s',
    (words) => {
      const { asks, change } = first(words);
      expect([asks, change]).toEqual([['day'], null]);
    },
  );

  it('knows both days', () => {
    expect(first('Elena gave notice yesterday, leaving January 31').change).toMatchObject({
      movedOutOn: '2027-01-31',
    });
  });

  it('is written on the lease that took over', () => {
    const running = { ...ELENA, renewedOn: '2027-02-01', renewedById: 'next' };
    const next = { ...ELENA, id: 'next', startsOn: '2027-02-01', renewsId: 'elena' };
    expect(read('Elena moved out', {}, { leases: [running, next] }).map(({ change }) => change)).toEqual([
      expect.objectContaining({ leaseId: 'next', movedOutOn: TODAY }),
    ]);
  });

  it.each([
    ['Elena gave notice, wants to move out January 31', '2027-01-31'],
    ['Elena sent notice, moving out January 31', '2027-01-31'],
  ])('knows the day in %s', (words, movedOutOn) => {
    expect(first(words).change).toMatchObject({ movedOutOn });
  });

  it('is nothing for the one who stayed on the new lease', () => {
    const before = { ...DANA, renewedOn: '2026-09-01', renewedById: 'now' };
    const now = lease('now', ['Dana Ruiz'], { propertyId: 'oakline', renewsId: 'dana' });
    expect(read('Lee moved out', {}, { leases: [before, now] })).toEqual([]);
  });

  it('is sooner than planned', () => {
    const planned = { ...ELENA, leftOn: '2027-01-15', movedOutOn: '2027-01-15', lastRent: '700.00' };
    expect(first('Elena moved out', {}, { leases: [planned] }).change).toMatchObject({
      movedOutOn: TODAY,
      before: { movedOutOn: '2027-01-15', lastRent: '700.00' },
    });
  });

  it('is not somebody who left already', () => {
    const left = { ...ELENA, leftOn: '2026-12-01', movedOutOn: '2026-12-01' };
    expect(read('Elena moved out', {}, { leases: [left] })).toEqual([]);
  });

  it('takes the day that the owner picks', () => {
    expect(first('Elena is moving out', { on: '2027-01-15' }).change).toMatchObject({
      movedOutOn: '2027-01-15',
    });
  });

  it.each([
    ['Marcus says the left burner is broken', 'The left burner is broken'],
    ['left burner is broken at Cedar', 'Left burner is broken'],
  ])('is not about the left side: %s', (words, title) => {
    expect(read(words).map((reading) => [reading.kind, reading.title])).toEqual([['repair', title]]);
  });

  it('is not about what somebody left', () => {
    expect(read('Elena left her keys')).toEqual([]);
  });
});

describe('a repair in the box', () => {
  it.each([
    [
      'The sink leaks in Unit B',
      {
        propertyId: 'fourth',
        unitId: 'fourth-B',
        title: 'The sink leaks',
        job: 'faucet_sink',
        urgency: 'normal',
      },
    ],
    ['Priya’s sink leaks', { propertyId: 'fourth', unitId: 'fourth-B', title: 'Sink leaks' }],
    [
      'Priya says the sink leaks',
      { title: 'The sink leaks', reportedBy: 'Priya Shah', reportedContact: '512-555-0110' },
    ],
    [
      'no heat at Cedar',
      { propertyId: 'cedar', unitId: null, title: 'No heat', job: 'ac_repair', urgency: 'urgent' },
    ],
    ['toilet won’t flush, Cedar', { title: 'Toilet won’t flush', job: 'toilet' }],
    ['Cedar needs a new lock', { title: 'Needs a new lock', job: 'lock' }],
    ['水槽漏水 Cedar', { propertyId: 'cedar', title: '水槽漏水', job: 'faucet_sink' }],
  ])('understands %s', (words, change) => {
    expect(first(words).change).toMatchObject({ as: 'repair', ...change });
  });

  it.each([
    ['Dana texted: smoke detector beeping', 'electrical', 'Smoke detector beeping'],
    ['tree fell on the fence at Oakline', 'fence', 'Tree fell on the fence'],
    ['oven doesn’t heat, unit D', 'appliance_repair', 'Oven doesn’t heat'],
  ])('knows what kind of work it is: %s', (words, job, title) => {
    expect(first(words).change).toMatchObject({ as: 'repair', job, title });
  });

  it.each(['smoke in Cedar', 'gas smell at Cedar', 'Cedar is locked out', 'toilet overflowing at Cedar'])(
    'can’t wait with %s',
    (words) => {
      expect(first(words).change).toMatchObject({ as: 'repair', urgency: 'urgent' });
    },
  );

  it.each([
    ['2 smoke detectors beeping at Cedar', '2 smoke detectors beeping'],
    ['Priya says 2 windows are broken', '2 windows are broken'],
    ['1 window broken, Cedar', '1 window broken'],
  ])('can be about more than one thing: %s', (words, title) => {
    expect(read(words).map((reading) => [reading.kind, reading.title])).toEqual([['repair', title]]);
  });

  it('is still one when somebody sent for help', () => {
    expect(first('Sent a plumber to Marcus, the sink leaks').kind).toBe('repair');
  });

  it('is where the tenant lives now', () => {
    const before = lease('before', ['Marcus Bell'], { propertyId: 'cedar', leftOn: '2026-06-01' });
    expect(first('Marcus says the sink leaks', {}, { leases: [before, MARCUS] }).where).toMatchObject({
      propertyId: 'fourth',
    });
  });

  it.each([
    ['Cedar has 2 broken windows, handyman coming Friday', '2 broken windows, handyman coming'],
    ['2 windows need to be fixed at Cedar', '2 windows need to be fixed'],
    ['2 windows won’t close at Cedar', '2 windows won’t close'],
    ['AC from 2019 is broken, Cedar', 'AC from 2019 is broken'],
    ['The 2015 furnace stopped working at Cedar', 'The 2015 furnace stopped working'],
    ['sink leaks since Elena moved out', 'Sink leaks since Elena moved out'],
    ['Marcus Bell says Priya’s sink leaks', 'Priya’s sink leaks'],
  ])('keeps its number and its names: %s', (words, title) => {
    const { kind, change } = first(words);
    expect([kind, change]).toEqual(['repair', expect.objectContaining({ title })]);
  });

  it.each([
    'gas leak fixed at Cedar',
    'plumber fixed the leak at Cedar',
    'sink no longer leaks at Cedar',
    'Cedar 水槽修好了',
  ])('is none once it’s fixed: %s', (words) => {
    expect(read(words)).toEqual([]);
  });

  it('is what the tenant has', () => {
    expect(first('Priya has no hot water').change).toMatchObject({
      title: 'No hot water',
      reportedBy: 'Priya Shah',
    });
  });

  it('is from the one who said so', () => {
    const both = {
      ...DANA,
      tenants: [
        { name: 'Dana Ruiz', email: null, phone: '512-555-0101' },
        { name: 'Lee Ruiz', email: null, phone: '512-555-0102' },
      ],
    };
    expect(first('Lee says the sink leaks', {}, { leases: [both] }).change).toMatchObject({
      reportedBy: 'Lee Ruiz',
      reportedContact: '512-555-0102',
    });
  });

  it('asks where, when two tenants have that name', () => {
    const other = lease('other', ['Marcus Lee'], { propertyId: 'cedar', place: 'Cedar townhouse' });
    const { asks, spots } = first('Marcus says the sink leaks', {}, { leases: [MARCUS, other] });
    expect([asks, spots.map(({ propertyId }) => propertyId)]).toEqual([['where'], ['fourth', 'cedar']]);
  });

  it('asks where, when nobody said', () => {
    const { asks, change } = first('the sink leaks');
    expect([asks, change]).toEqual([['where'], null]);
  });

  it.each(['sink leaks every month Cedar', 'AC broke at Cedar, needs a new part every year'])(
    'may come back again and again: %s',
    (words) => {
      expect(first(words).kind).toBe('repair');
    },
  );

  it('forgets a rental that the new words don’t fit', () => {
    const others = [CEDAR, place('elm', 'Elm Street', '9 Elm Street', ['B']), FOURTH];
    const { change, where } = first('the sink leaks in unit B', { where: IN_CEDAR }, { places: others });
    expect([change, where]).toEqual([null, null]);
  });

  it('only offers the rentals that fit', () => {
    const other = place('elm', 'Elm Street', '9 Elm Street', ['B']);
    const { spots } = first('the sink leaks in unit B', {}, { places: [FOURTH, CEDAR, other] });
    expect(spots.map(({ unitId }) => unitId)).toEqual(['fourth-B', 'elm-B']);
  });

  it('knows where it is when there is one rental', () => {
    expect(first('the sink leaks', {}, { places: [CEDAR] }).change).toMatchObject({ propertyId: 'cedar' });
  });
});

describe('an expense in the box', () => {
  it.each([
    [
      '84.12 Home Depot, Cedar',
      {
        vendor: 'Home Depot',
        name: 'Hardware',
        category: 'supplies',
        amount: '84.12',
        propertyId: 'cedar',
        spentOn: TODAY,
      },
    ],
    [
      'home depot 84.12 smoke alarms Cedar',
      { vendor: 'Home Depot', name: 'Hardware', description: 'Smoke alarms' },
    ],
    ['Yard guy 60 Cedar', { vendor: 'Lone Star Mowing', name: 'Yard guy', category: 'cleaning_maintenance' }],
    ['smoke alarms 45 Cedar', { vendor: '', description: 'Smoke alarms', category: 'supplies' }],
    ['ABC Plumbing 240 Oakline', { vendor: 'ABC Plumbing', category: 'repairs', propertyId: 'oakline' }],
    ['paid 240 to ABC Plumbing for the sink, Cedar', { vendor: 'ABC Plumbing', description: 'The sink' }],
    [
      'spent 14.50 on 2 filters at Lowe’s for Cedar',
      { vendor: 'Lowe’s', description: '2 filters', amount: '14.50' },
    ],
    ['insurance 900 Cedar yesterday', { category: 'insurance', spentOn: '2026-12-25' }],
    [
      'amazon 23.10 light bulbs Cedar',
      { vendor: 'Amazon', description: 'Light bulbs', category: 'supplies' },
    ],
    ['light bulbs 23.10 Amazon Cedar', { vendor: 'Amazon', description: 'Light bulbs' }],
    ['lone star 60 Cedar', { vendor: 'Lone Star Mowing', name: 'Yard guy' }],
    ['plumber 180 for the Cedar toilet', { vendor: 'Plumber', description: 'Toilet', category: 'repairs' }],
    ['repaint Cedar 650', { category: 'repairs' }],
    ['sent 180 to the City Plumbing, Cedar', { vendor: 'City Plumbing', description: '' }],
    ['paid the Lone Star Mowing 60 Cedar', { vendor: 'Lone Star Mowing', description: '' }],
    ['Tax return 300 Cedar', { category: 'legal_professional' }],
    ['12 Corner Store, hardware, Cedar', { vendor: 'Corner Store', name: 'Hardware', description: '' }],
    ['yard guy 60 mulch Cedar', { vendor: 'Lone Star Mowing', name: 'Yard guy', description: 'Mulch' }],
    ['Lowe’s $120 Cedar', { vendor: 'Lowe’s', category: 'supplies' }],
    ['insurance paid 900 Cedar', { description: 'Insurance' }],
    ['昨天在 Home Depot 买了灯泡 23.5 Cedar', { vendor: 'Home Depot', description: '灯泡', amount: '23.50' }],
    ['保险 900 Cedar', { description: '保险', category: 'insurance' }],
    ['昨天 Home Depot 花了 84.12 Cedar', { vendor: 'Home Depot', amount: '84.12', spentOn: '2026-12-25' }],
  ])('understands %s', (words, draft) => {
    expect(first(words).change).toMatchObject({ as: 'expense', clusterId: 'c', draft });
  });

  it('says what it is, where, and when', () => {
    const { title, about } = first('home depot 84.12 smoke alarms Cedar');
    expect([title, about]).toEqual(['Home Depot, $84.12', 'Smoke alarms. Hardware, Cedar townhouse, today.']);
  });

  it('doesn’t take a short name for a part of something else', () => {
    const past = [expense('Water', { category: 'utilities' })];
    expect(first('water heater 900 Cedar', {}, { past, bills: [] }).change).toMatchObject({
      draft: { vendor: '', description: 'Water heater', category: 'improvement' },
    });
  });

  it('still knows the short name on its own', () => {
    const past = [expense('Water', { category: 'utilities' })];
    expect(first('water bill 84 Cedar', {}, { past, bills: [] }).change).toMatchObject({
      draft: { vendor: 'Water', category: 'utilities' },
    });
  });

  it('asks which rental and what for, when nobody said', () => {
    const { asks, change } = first('84.12 Corner Store');
    expect([asks, change]).toEqual([['where', 'purpose'], null]);
  });

  it('takes what the owner picks', () => {
    const picked: Picked = { where: IN_CEDAR, purpose: { name: '', category: 'supplies' } };
    expect(first('84.12 Corner Store', picked).change).toMatchObject({
      as: 'expense',
      draft: { propertyId: 'cedar', category: 'supplies', vendor: 'Corner Store' },
    });
  });

  it('is for the whole rental, also when a unit was picked before', () => {
    const picked: Picked = { where: { clusterId: 'c', propertyId: 'fourth', unitId: 'fourth-B' } };
    expect(first('84.12 Home Depot', picked).where).toEqual({
      clusterId: 'c',
      propertyId: 'fourth',
      unitId: null,
    });
  });

  it('goes on the tax line that the name has in that group of rentals', () => {
    const names = [
      { name: 'Parts', category: 'supplies', clusterId: 'c' },
      { name: 'Parts', category: 'repairs', clusterId: 'other' },
    ] as Books['names'];
    const picked: Picked = { purpose: { name: 'Parts', category: 'repairs' } };
    expect(first('45 Corner Store, Cedar', picked, { names }).change).toMatchObject({
      draft: { name: 'Parts', category: 'supplies' },
    });
  });

  it('asks again when that group of rentals has no such name', () => {
    const names = [{ name: 'Parts', category: 'repairs', clusterId: 'other' }] as Books['names'];
    const picked: Picked = { purpose: { name: 'Parts', category: 'repairs' } };
    expect(first('45 Corner Store, Cedar', picked, { names }).change).toBeNull();
  });

  it('is a bill while the day is still to come', () => {
    expect(first('plumber 120 next Friday Cedar').change).toMatchObject({
      as: 'bill',
      title: 'Plumber',
      dueOn: '2027-01-01',
    });
  });

  it('can be for every rental', () => {
    const picked: Picked = { where: { clusterId: 'c', propertyId: null, unitId: null } };
    expect(first('84.12 Home Depot', picked).change).toMatchObject({ draft: { propertyId: 'shared' } });
  });

  it.each([
    ['zip ties 12 Home Depot Cedar', '12'],
    ['new pin lock 80 Cedar', '80'],
    ['return air vent 40 Cedar', '40'],
    ['deposit slip book 12 Cedar', '12'],
    ['raised garden bed 60 Cedar', '60'],
    ['check 55 to plumber 200 Cedar', '200'],
  ])('is an ordinary one: %s', (words, amount) => {
    const { kind, draft } = first(words);
    expect([kind, draft?.amount]).toEqual(['expense', amount]);
  });

  it.each([
    'Home Depot 84.12 2 months ago Cedar',
    'Home Depot 84.12 a month ago Cedar',
    'Home Depot 84.12 in October Cedar',
    'Home Depot 84.12 last year Cedar',
  ])('asks for the day when it was long ago: %s', (words) => {
    const { kind, asks, change } = first(words);
    expect([kind, asks, change]).toEqual(['expense', ['day'], null]);
  });

  it.each([
    ['Motel 6 80 Cedar', 'Motel 6', '80'],
    ['84 Lumber 40 Cedar', '84 Lumber', '40'],
  ])('leaves the number in the name of a store: %s', (words, vendor, amount) => {
    const past = [expense('Motel 6', {}), expense('84 Lumber', {})];
    expect(first(words, {}, { past }).change).toMatchObject({ draft: { vendor, amount } });
  });

  it('may be either when the number could be a year', () => {
    expect(read('Roof repair 2000, Cedar').map(({ kind }) => kind)).toEqual(['repair', 'expense']);
  });

  it('is paid, whatever comes later', () => {
    const { kind, change, draft } = first('paid plumber 240 Cedar, coming back next week');
    expect([kind, change?.as, draft?.amount, draft?.spentOn]).toEqual(['expense', 'expense', '240', TODAY]);
  });

  it('may also be a repair when something broke', () => {
    expect(read('fix the sink 240 Cedar').map(({ change }) => change?.as)).toEqual(['expense', 'repair']);
  });

  it.each([
    ['paid 2000 to fix the roof at Cedar', '2000', 'expense'],
    ['paid 85 Williams Glass to fix window, Cedar', '85', 'expense'],
    ['Paid 240 to fix Marcus’s sink', '240', 'expense'],
    ['Plumber for Priya’s sink 240 due Friday', '240', 'bill'],
    ['Plumber needs to be paid 240 Friday, Cedar', '240', 'bill'],
  ])('keeps its price: %s', (words, amount, kind) => {
    const { change } = first(words);
    expect([
      change?.as,
      change && 'draft' in change ? change.draft.amount : (change as { amount: string }).amount,
    ]).toEqual([kind, amount]);
  });

  it.each([
    ['Cleaning 150 after Elena moved out', '150', 'Cleaning after Elena moved out'],
    ['move out cleaning 200, Cedar', '200', 'Move out cleaning'],
    ['paid 1200 insurance for next year, Cedar', '1200', 'Insurance for next year'],
    ['84.12 from Home Depot for Priya', '84.12', ''],
    ['7/16 OSB 84 Home Depot, Cedar', '84', '7/16 OSB'],
    ['3/4 plywood 45 Home Depot 12/20, Cedar', '45', '3/4 plywood'],
  ])('is a cost, whatever else it mentions: %s', (words, amount, description) => {
    const { kind, draft } = first(words);
    expect([kind, draft?.amount, draft?.description]).toEqual(['expense', amount, description]);
  });

  it('is on the day that it was paid, also when it was for leaves', () => {
    const { kind, draft } = first('paid 120 for raking leaves on Dec 20, Cedar');
    expect([kind, draft?.spentOn]).toEqual(['expense', '2026-12-20']);
  });

  it('is on its day, also with a tenant called May', () => {
    const may = lease('may', ['May Chen'], { place: 'Cedar townhouse', propertyId: 'cedar' });
    expect(first('May 5 plumber 120, Oakline', {}, { leases: [may] }).change).toMatchObject({
      draft: { vendor: 'Plumber', amount: '120', spentOn: '2026-05-05' },
    });
  });

  it('goes to a company, also when a tenant has that name', () => {
    expect(first('paid Bell Plumbing 240, Cedar').change).toMatchObject({
      draft: { vendor: 'Bell Plumbing' },
    });
  });

  it('is where a tenant lives, when it is for them', () => {
    expect(first('84.12 Home Depot for Priya').change).toMatchObject({ draft: { propertyId: 'fourth' } });
  });
});

describe('a bill in the box', () => {
  it.each([
    ['HOA paid', { billId: 'hoa', amount: '320', paidOn: TODAY }],
    ['paid the HOA dues yesterday', { billId: 'hoa', amount: '320', paidOn: '2026-12-25' }],
    ['paid 330 for HOA', { billId: 'hoa', amount: '330' }],
    ['water bill paid 84.20', { billId: 'water', amount: '84.20' }],
    ['paid HOA 320 due 12/15', { billId: 'hoa', amount: '320' }],
    ['paid HOA yesterday, due 1/3', { billId: 'hoa', amount: '320', paidOn: '2026-12-25' }],
  ])('understands %s', (words, change) => {
    expect(first(words).change).toEqual({ as: 'paid bill', clusterId: 'c', paidOn: TODAY, ...change });
  });

  it('says which one, for which rental', () => {
    const { title, about } = first('HOA paid');
    expect([title, about]).toEqual([
      'HOA dues, $320.00 paid',
      'Oakline house, today. The next one goes on your list.',
    ]);
  });

  it.each(['付了电费', '付了电费 120', '电费付了 120', '电费 120'])('is found in Chinese: %s', (words) => {
    const power = bill('power', '电费', { amount: '120' });
    expect(first(words, {}, { bills: [power] }).change).toMatchObject({ billId: 'power', amount: '120' });
  });

  it('asks how much it was, when the bill has no amount', () => {
    const { asks, change } = first('water bill paid');
    expect([asks, change]).toEqual([['amount'], null]);
  });

  it.each(['pay HOA', 'pay the HOA', 'pay HOA on January 5'])('isn’t paid yet: %s', (words) => {
    expect(read(words)).toEqual([]);
  });

  it('has only arrived', () => {
    const { kind, asks } = first('got the gas bill 84, Cedar');
    expect([kind, asks]).toEqual(['bill', ['day']]);
  });

  it.each(['Water 90 due January 3, Fourth Street', 'Water 90 due January 5, Fourth Street'])(
    'gets its amount when it’s on the list already: %s',
    (words) => {
      expect(read(words).map(({ change }) => change)).toEqual([
        { as: 'bill amount', billId: 'water', clusterId: 'c', amount: '90', before: null },
      ]);
    },
  );

  it('is a new one when it’s due at another time', () => {
    expect(first('HOA 330 due March 3, Oakline').kind).toBe('bill');
  });

  it('may also be a cost of its own', () => {
    expect(read('paid 330 for HOA').map(({ change, asks }) => change?.as ?? asks)).toEqual([
      'paid bill',
      ['where'],
    ]);
  });

  it('asks when one that comes again and again is due', () => {
    const { asks, title } = first('lawn care 60 every month, Cedar');
    expect([asks, title]).toEqual([['day'], 'Lawn care, $60.00']);
  });

  it('is not about something that only shares a word with it', () => {
    expect(first('water heater 900 Cedar').change).toMatchObject({ as: 'expense' });
  });

  it.each([
    [
      'Water 84 due January 5, Cedar',
      { title: 'Water', amount: '84', dueOn: '2027-01-05', category: 'utilities', everyMonths: null },
    ],
    [
      'insurance 900 due 2/1 every year at Cedar',
      { title: 'Insurance', dueOn: '2027-02-01', everyMonths: 12 },
    ],
    ['got the electric bill 84 due January 5, Cedar', { title: 'Electric', dueOn: '2027-01-05' }],
    ['received tax bill 3200 due 1/31, Cedar', { title: 'Tax', dueOn: '2027-01-31', category: 'taxes' }],
    ['gas 40 due 12/20 Cedar', { dueOn: '2026-12-20' }],
    ['plumber coming Friday 200 Cedar', { title: 'Plumber', dueOn: '2027-01-01' }],
    ['need to pay insurance 900 by January 5, Cedar', { title: 'Insurance', dueOn: '2027-01-05' }],
  ])('writes down one that is still to pay: %s', (words, change) => {
    expect(first(words).change).toMatchObject({ as: 'bill', where: IN_CEDAR, ...change });
  });
});

describe('the box in Chinese', () => {
  afterEach(() => speak(null));

  it.each([
    [
      '昨天 Marcus 付了 300',
      ['Marcus Bell 的房租，$300.00', 'Fourth Street A 单元，昨天。 还欠 $1,150.00。'],
    ],
    ['Home Depot 23.5 Cedar', ['Home Depot，$23.50', 'Hardware，Cedar townhouse，今天。']],
    ['Cedar 水槽漏水', ['水槽漏水', 'Cedar townhouse 的维修。']],
  ])('says %s in Chinese', (words, says) => {
    speak(zh);
    const { title, about } = first(words);
    expect([title, about]).toEqual(says);
  });
});

describe('everything else in the box', () => {
  it.each([
    '',
    '  ',
    'Marcus',
    'settings',
    'Cedar',
    'Home Depot',
    'who is late',
    '512-555-0110',
    '2026-06-15',
    'drove 24 miles to Cedar',
    'Marcus owes 1450',
    'returned Elena’s deposit 1450',
    'Marcus paid his deposit 1450',
    'late fee 50 Marcus',
    'raise rent to 1500',
    'home depot refund 20',
    'lockbox code 4471',
    'Marcus is late',
    '86.42',
    '$1,450',
    'Marcus paid 700 and 750',
    'Marcus paid 1000, will pay the rest Friday',
    'Elena moved out and the sink leaks',
    'Priya and Marcus paid 1450',
    'Elena paid 1450 at Cedar',
    'Marcus hasn’t paid 1450',
    'Marcus hasnt paid',
    'Marcus never paid 1450',
    'Marcus did not pay 1450',
    'has Marcus paid 1450',
    'did Marcus pay?',
    'rent from Marcus is late',
    'Marcus is late with 1450',
    'Marcus will pay 1450 Friday',
    'Marcus is going to pay 1450 on the 5th',
    'Marcus promised 1450',
    'Elena isn’t moving out',
    'is Elena moving out',
    'Marcus 还没付 1450',
    'Marcus 付了多少',
    'how much did I spend at Home Depot in 2026',
    'Home Depot return 20 Cedar',
    'Home Depot credit 20 Cedar',
    'laundry income 40 Cedar',
    'sold the fridge 200 Cedar',
    '退货 20 Cedar',
    'plumber quote 240 Cedar',
    'roof estimate 9000 Cedar',
    'Marcus’s check bounced 1450',
    'rent for unit A is 1500',
    'paid $12345678901',
    'paid Marcus',
    'gave Marcus new keys',
    'Marcus rent',
    'Marcus pays 1450 next Friday',
    'Marcus 1450 due Friday',
    'Marcus 1450 every month',
    'plumber 5125550110',
  ])('leaves “%s” to the search', (words) => {
    expect(read(words)).toEqual([]);
  });
});
