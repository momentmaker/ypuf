import { describe, expect, it } from 'vitest';
import { insideOf, needInCard, type Room } from '../../src/client/inside.ts';
import type { Asked } from '../../src/shared/home.ts';
import type { Lease } from '../../src/shared/records.ts';
import type { Repair } from '../../src/shared/repairs.ts';

const TODAY = '2026-12-26';
const lease = (id: string, unitId: string | null, more: Partial<Lease> = {}): Lease =>
  ({
    id,
    unitId,
    propertyId: 'p',
    tenants: [{ name: `${id} Bell` }],
    startsOn: '2026-01-01',
    renewsId: null,
    renewedOn: null,
    leftOn: null,
    balance: '0.00',
    ...more,
  }) as unknown as Lease;
const repair = (id: string, unitId: string | null, title: string, status = 'new'): Repair =>
  ({ id, unitId, title, status }) as Repair;
const need = (kind: Asked['kind'], recordId: string, unit: string | null = null): Asked =>
  ({ id: `${kind} ${recordId}`, kind, recordId, unit, waitsUntil: null }) as Asked;

const UNITS = ['A', 'B', 'C'].map((name) => ({ id: name, name }));
const nothing = { leases: [], repairs: [], needs: [], today: TODAY };

describe('what is inside a house', () => {
  it('is a room for each unit, with whoever lives there', () => {
    const { rooms } = insideOf({
      ...nothing,
      units: UNITS,
      leases: [
        lease('Marcus', 'A'),
        lease('Tom', 'B', { leftOn: '2026-12-01' }),
        lease('Mia', 'B', { startsOn: '2027-01-15' }),
      ],
    });
    expect(rooms.map(({ name, lease: now, next }) => [name, now?.id, next?.id])).toEqual([
      ['A', 'Marcus', undefined],
      ['B', undefined, 'Mia'],
      ['C', undefined, undefined],
    ]);
  });

  it('puts what needs the owner in the room that it’s about, and the rest with the house', () => {
    const { rooms, rest } = insideOf({
      ...nothing,
      units: UNITS,
      leases: [lease('Marcus', 'A'), lease('Priya', 'B')],
      repairs: [repair('sink', 'B', 'Sink leaks'), repair('roof', null, 'Old roof')],
      needs: [
        need('rent', 'Marcus'),
        need('repair', 'sink'),
        need('repair', 'roof'),
        need('application', 'mia', 'C'),
        need('bill', 'tax'),
      ],
    });
    expect(rooms.map(({ needs }) => needs.map(({ id }) => id))).toEqual([
      ['rent Marcus'],
      ['repair sink'],
      ['application mia'],
    ]);
    expect(rest.map(({ id }) => id)).toEqual(['repair roof', 'bill tax']);
  });

  it('leaves an application with the house when it’s for no unit', () => {
    const { rest } = insideOf({ ...nothing, units: UNITS, needs: [need('application', 'mia')] });
    expect(rest).toHaveLength(1);
  });

  it('adds what somebody still owes on the lease before a renewal, and nothing from whoever lived there before', () => {
    const dana = { tenants: [{ name: 'Dana Ruiz' }] as Lease['tenants'] };
    const { rooms } = insideOf({
      ...nothing,
      units: UNITS,
      leases: [
        lease('Tom', 'A', {
          leftOn: '2026-11-30',
          balance: '1200.00',
          openSince: '2026-11-01',
          isLate: true,
        }),
        lease('before', 'A', {
          ...dana,
          renewedOn: '2026-12-20',
          balance: '745.00',
          openSince: '2026-12-01',
          isLate: true,
        }),
        lease('now', 'A', { ...dana, startsOn: '2026-12-20', renewsId: 'before' }),
      ],
    });
    expect(rooms[0]?.lease).toMatchObject({
      id: 'now',
      balance: '745.00',
      openSince: '2026-12-01',
      isLate: true,
    });
  });

  it('is a single room with everything in it when the whole place is one rental', () => {
    const { rooms, rest } = insideOf({
      ...nothing,
      units: [],
      leases: [lease('Dana', null)],
      needs: [need('rent', 'Dana'), need('bill', 'tax')],
    });
    expect(rooms).toHaveLength(1);
    expect(rooms[0]).toMatchObject({ name: null, lease: { id: 'Dana' } });
    expect(rooms[0]?.needs).toHaveLength(2);
    expect(rest).toEqual([]);
  });

  it('keeps a lease for all units with the house, so its rent is there once', () => {
    const { rooms, rest } = insideOf({
      ...nothing,
      units: UNITS,
      leases: [lease('Acme', null)],
      needs: [need('rent', 'Acme')],
    });
    expect(rooms.map(({ lease: now }) => now?.id)).toEqual(['Acme', 'Acme', 'Acme']);
    expect(rest).toHaveLength(1);
  });

  it.each([
    ['Sink leaks', 'water'],
    ['Water under the kitchen sink', 'water'],
    ['水龙头漏水', 'water'],
    ['Old water heater', 'other'],
    ['Heat is out', 'other'],
  ])('shows “%s” as %s', (title, broken) => {
    const repairs = [repair('r', 'A', title), repair('old', 'B', 'Sink', 'done')];
    const { rooms } = insideOf({ ...nothing, units: UNITS, repairs });
    expect(rooms.map((room) => room.broken)).toEqual([broken, null, null]);
  });
});

describe('what the card says', () => {
  const rent = (recordId: string) =>
    ({
      id: 'r',
      kind: 'rent',
      recordId,
      title: 'Unit B: Rent from Tom Bell',
      amount: '1200.00',
      due: '2026-11-16',
      since: null,
      waitsUntil: null,
    }) as unknown as Asked;
  const room = { lease: { id: 'mia' } } as Room;

  it('leaves out the name for whoever the card is about', () => {
    expect(needInCard(rent('mia'), room, TODAY)).toEqual({ name: '$1,200.00', about: '40 days late' });
  });

  it.each<[string, Room | null]>([
    ['somebody who lived there before', room],
    ['an empty home', { lease: undefined } as Room],
    ['the house itself', null],
  ])('says who owes it for %s', (_, where) => {
    expect(needInCard(rent('tom'), where, TODAY)).toEqual({
      name: 'Unit B: Rent from Tom Bell',
      about: '$1,200.00, 40 days late',
    });
  });
});
