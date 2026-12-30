import { describe, expect, it } from 'vitest';
import { doorsOf } from '../../src/client/doors.ts';
import type { Lease } from '../../src/shared/records.ts';

const TODAY = '2026-12-26';
let last = 0;
const lease = (name: string, more: Partial<Lease> = {}): Lease =>
  ({
    id: `l${last++}`,
    propertyId: name,
    unitId: null,
    tenants: [{ name }],
    startsOn: '2026-01-01',
    endsOn: '2027-06-30',
    renewsId: null,
    renewedOn: null,
    leftOn: null,
    movedOutOn: null,
    balance: '0.00',
    openSince: null,
    isLate: false,
    ...more,
  }) as unknown as Lease;
const saying = (leases: Lease[]) =>
  doorsOf(leases, TODAY).map(({ name, state, amount }) => `${name} ${state} ${amount}`);

describe('a front door for each tenant', () => {
  it('starts with whoever is late, then with what isn’t late yet', () => {
    const leases = [
      lease('Dana Ruiz'),
      lease('Lee Park', { balance: '900.00', openSince: '2026-12-25' }),
      lease('Marcus Bell', { balance: '1450.00', openSince: '2026-12-17', isLate: true }),
    ];
    expect(saying(leases)).toEqual(['Marcus late 1450.00', 'Lee open 900.00', 'Dana paid 0.00']);
  });

  it('is there for somebody who left and still owes something, and for nobody else who left', () => {
    const left = { leftOn: '2026-12-01', movedOutOn: '2026-12-01' };
    const leases = [
      lease('Tom Reed', left),
      lease('Ana Diaz', { ...left, balance: '300.00', openSince: '2026-11-01', isLate: true }),
    ];
    expect(saying(leases)).toEqual(['Ana late 300.00']);
  });

  it('isn’t there before they move in', () => {
    expect(saying([lease('Mia Torres', { startsOn: '2027-01-15' })])).toEqual([]);
  });

  it('is one for a lease and the one before it, and leads to the one that runs', () => {
    const before = lease('Grace Lindgren', {
      startsOn: '2025-01-01',
      renewedOn: '2026-01-01',
      balance: '100.00',
      openSince: '2025-12-01',
      isLate: true,
    });
    const now = lease('Grace Lindgren', { renewsId: before.id, balance: '50.00', openSince: '2026-12-01' });
    expect(saying([before, now])).toEqual(['Grace late 150.00']);
    expect(doorsOf([before, now], TODAY)[0]?.leaseId).toBe(now.id);
  });

  it('is never lit for somebody who is ahead', () => {
    expect(saying([lease('Grace Lindgren', { balance: '-200.00' })])).toEqual(['Grace paid 0.00']);
  });
});
