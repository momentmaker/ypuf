import { firstNamesOf } from '../shared/letters.ts';
import { fromCents, toCents } from '../shared/money.ts';
import type { Lease } from '../shared/records.ts';
import { isRunning } from './rent.ts';

export interface FrontDoor {
  leaseId: string;
  name: string;
  state: 'late' | 'open' | 'paid';
  /** What they owe, also from a lease before this one. Never less than nothing. */
  amount: string;
  /** Which of all doors it is, so that it keeps its color when the rent comes in. */
  nth: number;
}

const ORDER = { late: 0, open: 1, paid: 2 };

const homeAndPeople = ({ propertyId, unitId, tenants }: Lease): string =>
  JSON.stringify([propertyId, unitId, tenants.map(({ name }) => name)]);

/** One for whoever lives somewhere, and for whoever left and still owes something. Who is late comes first. */
export function doorsOf(leases: Lease[], today: string): FrontDoor[] {
  const owes = ({ balance, startsOn }: Lease) => startsOn <= today && toCents(balance) > 0;
  const groups = Map.groupBy(
    leases.filter((lease) => isRunning(lease, today) || owes(lease)),
    homeAndPeople,
  );
  return [...groups.values()]
    .flatMap((group, nth): FrontDoor[] => {
      const lease = group.find((one) => isRunning(one, today)) ?? group[0];
      if (!lease) return [];
      const cents = group.reduce((sum, { balance }) => sum + Math.max(0, toCents(balance)), 0);
      const state = group.some((one) => one.isLate) ? 'late' : cents > 0 ? 'open' : 'paid';
      return [{ leaseId: lease.id, name: firstNamesOf(lease.tenants), state, amount: fromCents(cents), nth }];
    })
    .toSorted((a, b) => ORDER[a.state] - ORDER[b.state]);
}
