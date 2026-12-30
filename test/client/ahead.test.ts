import { describe, expect, it } from 'vitest';
import { type Ahead, aheadHeading, monthsAhead, stopsAhead } from '../../src/client/ahead.ts';
import type { Equipment } from '../../src/shared/equipment.ts';
import type { Bill, Lease } from '../../src/shared/records.ts';
import type { Repair } from '../../src/shared/repairs.ts';
import type { TaxOverview } from '../../src/shared/taxes.ts';
import { writeIn } from '../../src/shared/translate.ts';
import type { LocalWeather } from '../../src/shared/weather.ts';
import { zh } from '../../src/shared/zh.ts';

const TODAY = '2026-12-29';

const bill = (title: string, dueOn: string, fields: Partial<Bill> = {}) =>
  ({
    id: `${title} ${dueOn} ${fields.propertyId ?? 'p1'}`,
    propertyId: 'p1',
    title,
    dueOn,
    amount: '285.00',
    estimate: null,
    category: 'other',
    everyMonths: 1,
    paysItself: false,
    expenseId: null,
    ...fields,
  }) as Bill;

const lease = (fields: Partial<Lease> = {}) =>
  ({
    id: 'l1',
    place: 'Creek house',
    tenants: [{ name: 'Dana Ruiz' }],
    startsOn: '2026-01-01',
    endsOn: null,
    leftOn: null,
    renewedOn: null,
    renewsId: null,
    movedOutOn: null,
    dueDay: 1,
    countFrom: '2026-01-01',
    graceDays: 2,
    rent: '1850.00',
    firstRent: null,
    lastRent: null,
    nextRentOn: null,
    deadlines: [],
    ...fields,
  }) as unknown as Lease;

const NOTHING: Ahead = {
  clusterId: 'c1',
  bills: [],
  leases: [],
  repairs: [],
  things: [],
  taxes: undefined,
  weather: [],
  names: new Map([
    ['p1', 'Creek house'],
    ['p2', 'Oak house'],
  ]),
};

const ahead = (fields: Partial<Ahead>, today = TODAY) =>
  stopsAhead({ ...NOTHING, ...fields }, today).filter(({ to }) => !to.startsWith('/tax-time'));
const words = (fields: Partial<Ahead>) => ahead(fields).map(({ on, name, about }) => [on, name, about]);

describe('the road ahead', () => {
  it('goes from the nearest day to the farthest, whatever they are about', () => {
    const repair = {
      id: 'r1',
      title: 'Heat tune-up',
      vendor: 'Hill Country Air',
      status: 'scheduled',
      scheduledOn: '2026-12-30',
      propertyId: 'p1',
      job: null,
    } as Repair;
    const leases = [lease({ endsOn: '2027-02-15', nextRentOn: '2027-01-01' })];
    expect(words({ bills: [bill('HOA dues', '2027-01-07')], repairs: [repair], leases })).toEqual([
      ['2026-12-30', 'Hill Country Air comes', 'Heat tune-up, Creek house'],
      ['2027-01-01', 'Rent day', '$1,850'],
      ['2027-01-07', 'HOA dues', '$285, Creek house'],
      ['2027-02-15', 'Dana’s lease ends', 'Creek house'],
    ]);
  });

  it('asks for the days of a first month, and not for all of it', () => {
    const start = { startsOn: '2027-01-15', countFrom: '2027-01-15', nextRentOn: '2027-01-15' };
    expect(words({ leases: [lease({ ...start, firstRent: '1014.52' })] })).toContainEqual([
      '2027-01-15',
      'Rent day',
      '$1,014.52',
    ]);
  });

  it('stays with the same account on every page it leads to', () => {
    const fields = { bills: [bill('Water', '2027-01-07')], leases: [lease({ nextRentOn: '2027-01-01' })] };
    expect(stopsAhead({ ...NOTHING, ...fields }, TODAY).map(({ to }) => to)).toEqual([
      '/rent?cluster=c1',
      '/bills?cluster=c1',
      '/tax-time/2026?cluster=c1',
    ]);
  });

  it('has a bill that several homes share only once', () => {
    const bills = [bill('HOA dues', '2027-01-07'), bill('HOA dues', '2027-01-07', { propertyId: 'p2' })];
    expect(words({ bills })).toEqual([['2027-01-07', 'HOA dues', '$570, 2 homes']]);
  });

  it('starts with what is late, and with a light on', () => {
    const [first] = ahead({ bills: [bill('Water', '2026-12-20'), bill('HOA dues', '2027-01-07')] });
    expect([first?.name, first?.isLate]).toEqual(['Water', true]);
  });

  it('leaves out what is done, over, or pays itself', () => {
    const bills = [
      bill('Paid', '2027-01-07', { expenseId: 'e1' }),
      bill('Mortgage', '2027-01-07', { paysItself: true }),
      bill('In two years', '2028-12-30'),
    ];
    const leases = [
      lease({ endsOn: '2027-02-15', renewedOn: '2027-02-16' }),
      lease({ id: 'l2', endsOn: '2026-11-30' }),
      lease({ id: 'l3', endsOn: '2027-06-30', leftOn: '2026-12-17' }),
    ];
    expect(words({ bills, leases })).toEqual([]);
  });

  it('knows who moves in and who moves out', () => {
    const leases = [
      lease({ startsOn: '2027-01-15', tenants: [{ name: 'Nina Park', email: null, phone: null }] }),
      lease({ id: 'l2', leftOn: '2027-01-31', endsOn: '2027-06-30' }),
    ];
    expect(ahead({ leases }).map(({ on, name }) => [on, name])).toEqual([
      ['2027-01-15', 'Nina moves in'],
      ['2027-01-31', 'Dana moves out'],
    ]);
  });

  it('names the unit in the language of the owner', () => {
    const leases = [lease({ place: 'Fourth Street, Unit C', endsOn: '2027-06-30' })];
    const [stop] = writeIn(zh, () => ahead({ leases }));
    expect(stop?.about).toBe('Fourth Street C 单元');
  });

  it('has the last day to protest only where ypuf knows the county', () => {
    const taxes = (match: string) =>
      ({
        nextSeason: { taxYear: 2027, deadline: '2027-05-17', isOpen: true },
        properties: [{ propertyId: 'p1', match, protests: [] }],
      }) as unknown as TaxOverview;
    expect(words({ taxes: taxes('matched') })).toEqual([
      ['2027-05-17', 'Last day to protest', '2027 property tax'],
    ]);
    expect(words({ taxes: taxes('not_covered') })).toEqual([]);
  });

  it('names the year that a hearing is about, also after the season for the next one began', () => {
    const protests = [{ taxYear: 2027, status: 'hearing', hearingAt: '2027-06-14T09:30' }];
    const taxes = {
      nextSeason: { taxYear: 2028, deadline: '2028-05-15', isOpen: false },
      properties: [{ propertyId: 'p1', match: 'matched', protests }],
    } as unknown as TaxOverview;
    const [hearing] = ahead({ taxes }, '2027-05-20');
    expect([hearing?.name, hearing?.about]).toEqual(['Protest hearing', '2027 property tax']);
  });

  it('leaves out a freeze where only somebody else has a rental', () => {
    const freeze = { from: '2026-12-30T22:00:00-06:00', until: '2026-12-31T09:00:00-06:00', low: 9 };
    expect(words({ weather: [{ freeze, propertyIds: ['in Amarillo'] } as unknown as LocalWeather] })).toEqual(
      [],
    );
  });

  it('has a freeze, and a warranty before it runs out', () => {
    const freeze = { from: '2026-12-30T22:00:00-06:00', until: '2026-12-31T09:00:00-06:00', low: 21 };
    const things = [
      { id: 'q1', propertyId: 'p1', kind: 'refrigerator', name: 'Fridge', warrantyUntil: '2027-03-01' },
      { id: 'q2', propertyId: 'p1', kind: 'refrigerator', name: 'Old', warrantyUntil: '2026-03-01' },
    ] as Equipment[];
    expect(words({ weather: [{ freeze, propertyIds: ['p1'] } as unknown as LocalWeather], things })).toEqual([
      ['2026-12-30', 'Hard freeze', 'Down to 21°'],
      ['2027-03-01', 'Warranty ends: Fridge', 'Creek house'],
    ]);
  });

  it.each([
    [TODAY, '2027-04-15', '/tax-time/2026?cluster=c1'],
    ['2027-05-01', '2028-04-17', '/tax-time/2027?cluster=c1'],
  ])('on %s has the next tax return on %s', (today, on, to) => {
    const stops = stopsAhead({ ...NOTHING, leases: [lease()] }, today);
    expect(stops.map((stop) => [stop.on, stop.to])).toEqual([[on, to]]);
  });
});

describe('the months along the road', () => {
  it('come once each, with the late ones before today', () => {
    const stops = ahead({
      bills: [bill('Water', '2026-12-20'), bill('Gas', '2027-01-03'), bill('HOA dues', '2027-01-07')],
    });
    expect(monthsAhead(stops, TODAY).map(({ title, stops: here }) => [title, here.length])).toEqual([
      ['Late', 1],
      ['January 2027', 2],
    ]);
  });
});

describe('the heading of the road', () => {
  it('says what comes next', () => {
    const next = (bills: Bill[]) => aheadHeading(ahead({ bills }), TODAY);
    expect(next([bill('Water', '2026-12-20'), bill('HOA dues', '2027-01-07')])).toBe(
      'Next: HOA dues, January 7.',
    );
    expect(next([bill('HOA dues', TODAY)])).toBe('Today: HOA dues.');
    expect(next([])).toBe('Nothing ahead for now.');
  });
});
