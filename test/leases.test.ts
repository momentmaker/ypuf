import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import type { Lease, LeaseDetail } from '../src/shared/records.ts';
import { asPerson, createUser, errorCode, errorMessage, leaseInput, propertyInput } from './support.ts';

async function setUp(lease: Record<string, unknown> = {}, property: Record<string, unknown> = {}) {
  const sam = await createUser();
  const call = asPerson(sam);
  const { id: propertyId } = await call(
    'create_property',
    propertyInput(sam.clusterId, { nickname: 'Creek house', ...property }),
  );
  const { id: leaseId } = await call('create_lease', leaseInput(propertyId, lease));
  const seen = (today = '2026-12-24'): Promise<LeaseDetail> => call('get_lease', { leaseId, today });
  const listed = (input: Record<string, unknown> = {}): Promise<Lease[]> =>
    call('list_leases', { clusterId: sam.clusterId, today: '2026-12-24', ...input });
  return { sam, call, propertyId, leaseId, seen, listed };
}

describe('leases', () => {
  it('says what the tenants owe today', async () => {
    // #given
    const { call, leaseId, seen } = await setUp();
    // #when
    await call('record_payment', { leaseId, paidOn: '2026-10-01', amount: '1850.00' });
    await call('record_payment', { leaseId, paidOn: '2026-11-03', amount: '1000.00' });
    // #then
    expect(await seen()).toMatchObject({
      place: 'Creek house',
      balance: '2700.00',
      openSince: '2026-11-01',
      isLate: true,
      nextRentOn: '2027-01-01',
      thisMonth: { due: '1850.00', paid: '0.00' },
      lastRents: [
        { on: '2026-10-01', state: 'on_time' },
        { on: '2026-11-01', state: 'late' },
        { on: '2026-12-01', state: 'late' },
      ],
      ledger: [
        { on: '2026-12-01', amount: '1850.00', paid: '0.00' },
        { on: '2026-11-01', amount: '1850.00', paid: '1000.00' },
        { on: '2026-10-01', amount: '1850.00', paid: '1850.00' },
      ],
    });
  });

  it('starts counting with this month when the tenants have lived there for years', async () => {
    const { seen } = await setUp({ startsOn: '2021-03-01', endsOn: null, countFrom: undefined });
    expect((await seen()).ledger.map(({ on }) => on)).toEqual(['2026-12-01']);
  });

  it('belongs to one unit when the property has several', async () => {
    // #given
    const { call, propertyId, listed } = await setUp();
    const { units } = await call('set_units', { propertyId, units: [{ name: 'A' }, { name: 'B' }] });
    // #when
    await call('create_lease', leaseInput(propertyId, { unitId: units[1].id }));
    // #then
    expect((await listed()).map(({ place }) => place)).toContain('Creek house, Unit B');
  });

  it('refuses a unit of another property', async () => {
    const { call, sam, propertyId } = await setUp();
    const other = await call('create_property', propertyInput(sam.clusterId, { street: '2 Elm St' }));
    const { units } = await call('set_units', { propertyId: other.id, units: [{ name: 'A' }] });
    const attempt = call('create_lease', leaseInput(propertyId, { unitId: units[0].id }));
    expect(await errorCode(attempt)).toBe('not_found');
  });

  it('refuses a lease that ends before it starts', async () => {
    const { call, leaseId } = await setUp();
    expect(await errorCode(call('update_lease', { leaseId, endsOn: '2026-01-01' }))).toBe('invalid_input');
  });

  describe('renewing', () => {
    async function renewed() {
      const set = await setUp();
      const { id } = await set.call('renew_lease', {
        leaseId: set.leaseId,
        startsOn: '2026-12-01',
        endsOn: '2027-11-30',
        rent: '1925.00',
      });
      const next: LeaseDetail = await set.call('get_lease', { leaseId: id, today: '2026-12-24' });
      return { ...set, next };
    }

    it('keeps the old rent for the old months, and the new rent from then on', async () => {
      const { seen, next } = await renewed();
      const rents = [...(await seen()).ledger, ...next.ledger].map(({ on, amount }) => [on, amount]);
      expect(rents).toEqual([
        ['2026-11-01', '1850.00'],
        ['2026-10-01', '1850.00'],
        ['2026-12-01', '1925.00'],
      ]);
    });

    it('brings the tenants and the deposit along', async () => {
      const { next } = await renewed();
      expect(next).toMatchObject({ tenants: [{ name: 'Dana Ruiz' }], deposit: '1850.00' });
    });

    it('happens once', async () => {
      const { call, leaseId } = await renewed();
      const again = call('renew_lease', { leaseId, startsOn: '2027-01-01', endsOn: null });
      expect(await errorCode(again)).toBe('conflict');
    });

    it('keeps the old lease in the list until the new one starts, even when nothing is open', async () => {
      // #given
      const { call, leaseId, listed } = await setUp({ endsOn: '2027-01-31' });
      const { id: nextId } = await call('renew_lease', { leaseId, startsOn: '2027-02-01', endsOn: null });
      await call('record_payment', { leaseId, paidOn: '2026-12-01', amount: '7400.00' });
      const idsOn = async (today: string) => (await listed({ today })).map(({ id }) => id);
      // #then
      expect([await idsOn('2026-12-24'), await idsOn('2027-02-01')]).toEqual([[nextId, leaseId], [nextId]]);
    });

    it('still has the rent of this month on the old lease, for a page that adds it up', async () => {
      // #given
      const { call, leaseId, listed } = await setUp();
      await call('renew_lease', { leaseId, startsOn: '2026-12-15', endsOn: null });
      // #when
      await call('record_payment', { leaseId, paidOn: '2026-12-01', amount: '9250.00' });
      // #then
      const months = async (includePast: boolean) =>
        (await listed({ includePast })).map(({ thisMonth }) => thisMonth.due);
      expect([await months(false), await months(true)]).toEqual([['0.00'], ['0.00', '1850.00']]);
    });

    it('drops the old lease from the list once it is paid', async () => {
      const { call, leaseId, listed, next } = await renewed();
      await call('record_payment', { leaseId, paidOn: '2026-11-01', amount: '3700.00' });
      expect((await listed()).map(({ id }) => id)).toEqual([next.id]);
    });
  });

  describe('leaving after a renewal, before it starts', () => {
    it('is over for the old lease, too', async () => {
      // #given
      const { call, leaseId, listed } = await setUp({ endsOn: '2027-01-31', deposit: '0.00' });
      const { id: nextId } = await call('renew_lease', { leaseId, startsOn: '2027-02-01', endsOn: null });
      await call('record_payment', { leaseId, paidOn: '2026-12-01', amount: '7400.00' });
      // #when
      await call('end_lease', { leaseId: nextId, movedOutOn: '2027-01-10', forwardingAddress: null });
      // #then
      const [before, after] = [await listed({ today: '2027-01-09' }), await listed({ today: '2027-01-10' })];
      expect(before.find(({ id }) => id === leaseId)?.leftOn).toBe('2027-01-10');
      expect(after.map(({ id }) => id)).not.toContain(leaseId);
    });
  });

  describe('moving out', () => {
    it('keeps them in the list until the day they leave', async () => {
      // #given
      const { call, leaseId, listed } = await setUp({ deposit: '0.00' });
      await call('record_payment', { leaseId, paidOn: '2026-12-01', amount: '9250.00' });
      // #when
      await call('end_lease', { leaseId, movedOutOn: '2027-01-31', forwardingAddress: null });
      // #then
      expect([await listed(), await listed({ today: '2027-02-01' })].map((leases) => leases.length)).toEqual([
        1, 0,
      ]);
    });

    it('stops the rent and starts the clock for the deposit', async () => {
      // #given
      const { call, leaseId, seen } = await setUp();
      // #when
      await call('end_lease', { leaseId, movedOutOn: '2026-11-15', forwardingAddress: '9 Oak Ln, Austin' });
      // #then
      expect(await seen()).toMatchObject({
        balance: '3700.00',
        nextRentOn: null,
        deadlines: [{ kind: 'deposit', due: '2026-12-15', law: { cite: 'Texas Property Code 92.103' } }],
      });
    });

    it('counts what was kept from the deposit as income', async () => {
      const { sam, call, leaseId, propertyId, seen } = await setUp();
      await call('end_lease', { leaseId, movedOutOn: '2026-11-15' });
      const deductions = [{ what: 'Broken bedroom window', amount: '240.00' }];
      await call('settle_deposit', { leaseId, settledOn: '2026-12-10', deductions });
      expect((await seen()).deadlines).toEqual([]);
      expect(await call('summarize_rent', { clusterId: sam.clusterId, year: 2026 })).toEqual({
        year: 2026,
        properties: [{ propertyId, received: '240.00' }],
        total: '240.00',
      });
    });

    it('refuses to keep more than the deposit', async () => {
      const { call, leaseId } = await setUp({ deposit: '500.00' });
      await call('end_lease', { leaseId, movedOutOn: '2026-11-15' });
      const deductions = [
        { what: 'Carpet', amount: '400.00' },
        { what: 'Door', amount: '100.01' },
      ];
      const attempt = call('settle_deposit', { leaseId, settledOn: '2026-12-10', deductions });
      expect(await errorCode(attempt)).toBe('invalid_input');
    });

    it('needs the move-out before the deposit is settled', async () => {
      const { call, leaseId } = await setUp();
      expect(await errorCode(call('settle_deposit', { leaseId, settledOn: '2026-12-10' }))).toBe('conflict');
    });
  });

  describe('a month that isn’t a whole one', () => {
    const movingIn = { startsOn: '2026-12-15', endsOn: '2027-12-14', countFrom: undefined };
    const rents = ({ ledger }: LeaseDetail) => ledger.map(({ on, amount, days }) => [on, amount, days]);
    const firstDays = { from: '2026-12-15', through: '2026-12-31' };

    it('asks new tenants for the days in it, on the day they move in', async () => {
      const { seen } = await setUp({ ...movingIn });
      const lease = await seen();
      expect([rents(lease), lease.firstRent, lease.thisMonth.due]).toEqual([
        [['2026-12-15', '1014.52', firstDays]],
        '1014.52',
        '1014.52',
      ]);
    });

    it('says before they move in when that is due', async () => {
      const { seen } = await setUp({ ...movingIn });
      expect((await seen('2026-12-10')).nextRentOn).toBe('2026-12-15');
    });

    it.each([
      ['another amount', '900.00', [['2026-12-15', '900.00', firstDays]]],
      ['the whole month', '1850.00', [['2026-12-15', '1850.00', null]]],
      ['nothing', '0.00', []],
    ])('asks for %s when the owner says so', async (_, firstRent, expected) => {
      const { seen } = await setUp({ ...movingIn, firstRent });
      expect(rents(await seen())).toEqual(expected);
    });

    it('counts again when the owner corrects the first day or the rent', async () => {
      const { call, leaseId, seen } = await setUp({ ...movingIn });
      await call('update_lease', { leaseId, startsOn: '2026-12-20', rent: '1550.00' });
      expect(rents(await seen())).toEqual([
        ['2026-12-20', '600.00', { from: '2026-12-20', through: '2026-12-31' }],
      ]);
    });

    it.each([
      [
        'an earlier day',
        '2026-12-10',
        [['2026-12-10', '1312.90', { from: '2026-12-10', through: '2026-12-31' }]],
      ],
      ['the 1st', '2026-12-01', [['2026-12-01', '1850.00', null]]],
      [
        'a day long ago, with everything before this month settled',
        '2025-03-10',
        [['2026-12-01', '1850.00', null]],
      ],
    ])('starts the books again when the first day is corrected to %s', async (_, startsOn, expected) => {
      const { call, leaseId, seen } = await setUp({ ...movingIn, today: '2026-12-24' });
      await call('update_lease', { leaseId, startsOn });
      expect(rents(await seen())).toEqual(expected);
    });

    it('starts the books again when a lease begins a month earlier than somebody typed', async () => {
      const { call, leaseId, seen } = await setUp({ ...movingIn, startsOn: '2027-02-15', endsOn: null });
      await call('update_lease', { leaseId, startsOn: '2027-01-20' });
      expect((await seen()).nextRentOn).toBe('2027-01-20');
    });

    it('forgets what the owner said about a month that is a whole one now', async () => {
      const { call, leaseId, seen } = await setUp({ ...movingIn, firstRent: '900.00' });
      await call('update_lease', { leaseId, startsOn: '2027-01-01' });
      expect((await seen()).firstRent).toBeNull();
    });

    it('keeps what the owner said when something else is corrected', async () => {
      const { call, leaseId, seen } = await setUp({ ...movingIn, firstRent: '900.00' });
      await call('update_lease', { leaseId, rent: '1550.00' });
      expect((await seen()).firstRent).toBe('900.00');
    });

    it('leaves books from before ypuf counted days as they are', async () => {
      // #given
      const { call, leaseId, seen } = await setUp({ ...movingIn, today: '2026-12-01' });
      await env.DB.prepare('UPDATE leases SET first_rent_cents = NULL WHERE id = ?').bind(leaseId).run();
      // #when
      await call('update_lease', { leaseId, notes: 'Two cats' });
      // #then
      expect(rents(await seen())).toEqual([]);
    });

    it('goes on with whole months when the same tenants renew', async () => {
      // #given
      const { call, leaseId } = await setUp({ startsOn: '2025-12-15', endsOn: '2026-12-14' });
      // #when
      const { id } = await call('renew_lease', { leaseId, startsOn: '2026-12-15', endsOn: null });
      // #then
      const next: LeaseDetail = await call('get_lease', { leaseId: id, today: '2027-01-02' });
      expect(rents(next)).toEqual([['2027-01-01', '1850.00', null]]);
    });

    const leaving = { startsOn: '2025-12-15', endsOn: '2026-12-14', countFrom: '2026-12-01' };
    const lastDays = { from: '2026-12-01', through: '2026-12-14' };

    it('asks tenants who leave for the days up to then', async () => {
      const { call, leaseId, seen } = await setUp({ ...leaving });
      await call('end_lease', { leaseId, movedOutOn: '2026-12-14' });
      expect(rents(await seen())).toEqual([['2026-12-01', '835.48', lastDays]]);
    });

    it('asks tenants who leave for what the owner says', async () => {
      const { call, leaseId, seen } = await setUp({ ...leaving });
      await call('end_lease', { leaseId, movedOutOn: '2026-12-14', lastRent: '500.00' });
      expect(rents(await seen())).toEqual([['2026-12-01', '500.00', lastDays]]);
    });

    const early = { startsOn: '2025-12-15', endsOn: '2027-05-14', countFrom: '2026-12-01' };

    it.each([
      ['the whole month when the lease runs on', undefined, [['2026-12-01', '1850.00', null]]],
      ['less when the owner lets them go early', '835.48', [['2026-12-01', '835.48', lastDays]]],
    ])('asks tenants who leave for %s', async (_, lastRent, expected) => {
      const { call, leaseId, seen } = await setUp({ ...early });
      await call('end_lease', { leaseId, movedOutOn: '2026-12-14', lastRent });
      expect(rents(await seen())).toEqual(expected);
    });

    it('asks for the whole month when they leave before its rent is due and the lease runs on', async () => {
      const { call, leaseId, seen } = await setUp({ ...early, dueDay: 15 });
      await call('end_lease', { leaseId, movedOutOn: '2026-12-10' });
      expect(rents(await seen())).toEqual([['2026-12-10', '1850.00', null]]);
    });

    it('asks for no more than the first part when they leave in the month they came', async () => {
      const { call, leaseId, seen } = await setUp({ ...movingIn });
      await call('end_lease', { leaseId, movedOutOn: '2026-12-20' });
      expect(rents(await seen())).toEqual([['2026-12-15', '1014.52', firstDays]]);
    });

    it('takes a whole last month back as it was', async () => {
      const { call, leaseId, seen } = await setUp({ ...leaving });
      await call('end_lease', { leaseId, movedOutOn: '2026-12-14', lastRent: null });
      expect(rents(await seen())).toEqual([['2026-12-01', '1850.00', null]]);
    });

    it('keeps what the owner said when only the new address is added', async () => {
      const { call, leaseId, seen } = await setUp({ ...leaving });
      const movedOutOn = '2026-12-14';
      await call('end_lease', { leaseId, movedOutOn, lastRent: '500.00' });
      await call('end_lease', { leaseId, movedOutOn, forwardingAddress: '9 New St' });
      expect((await seen()).lastRent).toBe('500.00');
    });

    it('asks for the whole month again when they stay after all', async () => {
      const { call, leaseId, seen } = await setUp({ ...leaving });
      await call('end_lease', { leaseId, movedOutOn: '2026-12-14' });
      await call('end_lease', { leaseId, movedOutOn: null });
      expect(rents(await seen())).toEqual([['2026-12-01', '1850.00', null]]);
    });
  });

  describe('late fees', () => {
    it('refuses one before Texas allows it, and says when it does', async () => {
      const { call, leaseId } = await setUp({ startsOn: '2026-12-01', countFrom: '2026-12-01' });
      const early = call('add_charge', { leaseId, kind: 'late_fee', on: '2026-12-03', amount: '75.00' });
      expect(await errorMessage(early)).toContain('allowed from 2026-12-04');
    });

    it('refuses one when no rent is open', async () => {
      const { call, leaseId } = await setUp({ startsOn: '2026-12-01', countFrom: '2026-12-01' });
      await call('record_payment', { leaseId, paidOn: '2026-12-01', amount: '1850.00' });
      const attempt = call('add_charge', { leaseId, kind: 'late_fee', on: '2026-12-10', amount: '75.00' });
      expect(await errorCode(attempt)).toBe('invalid_input');
    });

    it('says what counts as reasonable', async () => {
      const { seen } = await setUp({ startsOn: '2026-12-01', countFrom: '2026-12-01' });
      expect((await seen()).lateFee).toMatchObject({ allowedFrom: '2026-12-04', most: '222.00' });
    });
  });

  it.each([
    ['a room without a lease', { moment: 'in', room: 'Kitchen' }],
    ['a room without a moment', { room: 'Kitchen' }],
  ])('refuses a photo of %s', async (_, input) => {
    const { call, sam, leaseId } = await setUp();
    const about = 'moment' in input ? input : { ...input, leaseId };
    const photo = { clusterId: sam.clusterId, kind: 'photo', name: 'a.jpg' };
    expect(await errorCode(call('create_upload', { ...photo, ...about }))).toBe('invalid_input');
  });

  describe('on the home screen', () => {
    const needsOn = async (call: Awaited<ReturnType<typeof setUp>>['call'], today: string) =>
      (await call('get_home', { today })).homes[0].needs;

    it('light a window once rent is late', async () => {
      const { call, leaseId } = await setUp({ countFrom: '2026-12-01' });
      await call('update_lease', { leaseId, rekeyedOn: '2026-10-01' });
      expect(await needsOn(call, '2026-12-04')).toEqual([]);
      expect(await needsOn(call, '2026-12-05')).toMatchObject([
        { kind: 'rent', title: 'Rent from Dana Ruiz', amount: '1850.00', due: '2026-12-01' },
      ]);
    });

    it('name the unit when there are several', async () => {
      const { call, propertyId } = await setUp({ countFrom: '2027-01-01', startsOn: '2027-01-01' });
      const { units } = await call('set_units', { propertyId, units: [{ name: 'A' }, { name: 'B' }] });
      const lease = { unitId: units[1].id, countFrom: '2026-12-01', startsOn: '2024-01-01', endsOn: null };
      await call('create_lease', leaseInput(propertyId, lease));
      expect((await needsOn(call, '2026-12-24')).map(({ title }: { title: string }) => title)).toEqual([
        'Unit B: Rent from Dana Ruiz',
      ]);
    });

    it('count down to the day the deposit is due', async () => {
      const { call, leaseId } = await setUp({ countFrom: '2026-12-01' });
      await call('end_lease', { leaseId, movedOutOn: '2026-11-30' });
      expect(await needsOn(call, '2026-12-24')).toMatchObject([
        { kind: 'deadline', title: 'Return the deposit', amount: '1850.00', due: '2026-12-30' },
      ]);
    });
  });

  it('shows each room at move-in and move-out', async () => {
    // #given
    const { call, leaseId, seen } = await setUp();
    // #when
    for (const [moment, note] of [
      ['in', 'New carpet'],
      ['in', 'New carpet, one loose edge'],
      ['out', 'Burn by the door'],
    ]) {
      await call('note_condition', { leaseId, moment, room: 'Bedroom', note });
    }
    // #then
    expect((await seen()).condition.notes).toEqual([
      { leaseId, moment: 'in', room: 'Bedroom', note: 'New carpet, one loose edge' },
      { leaseId, moment: 'out', room: 'Bedroom', note: 'Burn by the door' },
    ]);
  });
});

describe('late rent on the street', () => {
  it('comes with the reminder, ready to text from the owner’s own phone', async () => {
    // #given
    const sam = await createUser('Sam Rivera');
    const call = asPerson(sam);
    const { id: propertyId } = await call('create_property', propertyInput(sam.clusterId));
    const tenants = [{ name: 'Dana Ruiz', phone: '(512) 555-0147' }, { name: 'Lee Ruiz' }];
    const dates = { startsOn: '2026-12-01', countFrom: '2026-12-01' };
    const { id: leaseId } = await call('create_lease', leaseInput(propertyId, { tenants, ...dates }));
    const reminder = async () => (await call('get_home', { today: '2026-12-23' })).homes[0].needs[0].reminder;
    const before = await reminder();
    // #when
    const { id: messageId } = await call('draft_usual_message', { leaseId, about: { kind: 'late_rent' } });
    await call('text_message', { messageId });
    // #then
    const message = (await call('get_lease', { leaseId })).messages[0];
    expect(before).toEqual({
      phones: [{ name: 'Dana Ruiz', phone: '(512) 555-0147' }],
      body: message.body,
      lastSentAt: null,
    });
    expect((await reminder()).lastSentAt).toBe(message.sentAt);
  });
});
