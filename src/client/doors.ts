import { firstNamesOf } from '../shared/letters.ts';
import { fromCents, toCents } from '../shared/money.ts';
import type { Lease } from '../shared/records.ts';
import { householdOf, isRunning, withAllOwed } from './rent.ts';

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

function householdsOf(leases: Lease[], today: string): Map<string, Lease[]> {
  const owes = ({ balance, startsOn }: Lease) => startsOn <= today && toCents(balance) > 0;
  return Map.groupBy(
    leases.filter((lease) => isRunning(lease, today) || owes(lease)),
    householdOf,
  );
}

/** Which color the door of each household has. */
export const colorsOf = (leases: Lease[], today: string): Map<string, number> =>
  new Map([...householdsOf(leases, today).keys()].map((household, nth) => [household, nth]));

/** One for whoever lives somewhere, and for whoever left and still owes something. Who is late comes first. */
export function doorsOf(leases: Lease[], today: string): FrontDoor[] {
  return [...householdsOf(leases, today).values()]
    .flatMap((group, nth): FrontDoor[] => {
      const lease = group.find((one) => isRunning(one, today)) ?? group[0];
      if (!lease) return [];
      const { balance, isLate } = withAllOwed(lease, group);
      const cents = Math.max(0, toCents(balance));
      const state = isLate ? 'late' : cents > 0 ? 'open' : 'paid';
      return [{ leaseId: lease.id, name: firstNamesOf(lease.tenants), state, amount: fromCents(cents), nth }];
    })
    .toSorted((a, b) => ORDER[a.state] - ORDER[b.state]);
}
