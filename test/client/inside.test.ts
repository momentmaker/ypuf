import { describe, expect, it } from 'vitest';
import { insideOf } from '../../src/client/inside.ts';
import type { Asked } from '../../src/shared/home.ts';
import type { Lease, ListingDetail } from '../../src/shared/records.ts';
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
const listing = (unitId: string | null, status = 'posted'): ListingDetail =>
  ({ unitId, status }) as unknown as ListingDetail;
const need = (kind: Asked['kind'], recordId: string): Asked =>
  ({ id: `${kind} ${recordId}`, kind, recordId, waitsUntil: null }) as Asked;

const UNITS = ['A', 'B', 'C'].map((name) => ({ id: name, name }));
const nothing = { leases: [], repairs: [], listings: [], needs: [], today: TODAY };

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
      listings: [listing('C'), listing('A', 'closed')],
      needs: [
        need('rent', 'Marcus'),
        need('repair', 'sink'),
        need('repair', 'roof'),
        need('application', 'mia'),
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

  it('leaves an application with the house when more than one unit is up for rent', () => {
    const { rest } = insideOf({
      ...nothing,
      units: UNITS,
      listings: [listing('B'), listing('C')],
      needs: [need('application', 'mia')],
    });
    expect(rest).toHaveLength(1);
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
