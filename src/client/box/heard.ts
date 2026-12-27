import type { CategoryId } from '../../shared/categories.ts';
import type { Bill, Expense, ExpenseName, Lease } from '../../shared/records.ts';
import { isRunning, namesOf } from '../rent.ts';
import { amountIn, dayIn, type Lean, type Place, paidWithIn, placesIn, tenantsIn } from './said.ts';
import { DUE, MOVES, WILL_MOVE } from './vocabulary.ts';

/** What ypuf knows already, from every group of rentals that the person can add to. */
export interface Books {
  today: string;
  places: Place[];
  leases: Lease[];
  bills: Bill[];
  /** Newest first. */
  past: Expense[];
  names: (ExpenseName & { clusterId: string })[];
}

export interface Where {
  clusterId: string;
  /** Null when it's for all of them. */
  propertyId: string | null;
  unitId: string | null;
}

export interface Purpose {
  name: string;
  category: CategoryId;
}

/** What the person chose, because their words didn't say. */
export interface Picked {
  where?: Where | undefined;
  purpose?: Purpose | undefined;
  amount?: string | undefined;
  on?: string | undefined;
}

/** Somebody's words, with everything that ypuf knows taken out of them. */
export interface Heard {
  typed: string;
  books: Books;
  picked: Picked;
  day: string | null;
  amount: string | null;
  paidWith: string | null;
  spots: Where[];
  tenants: Lease[];
  /** What's left once those are out. */
  rest: string;
  /** The same, on each side of the amount. */
  sides: [string, string];
}

export function hear(typed: string, books: Books, picked: Picked): Heard {
  const lean: Lean = DUE.test(typed) || (MOVES.test(typed) && WILL_MOVE.test(typed)) ? 'next' : 'past';
  const paidWith = paidWithIn(typed.trim());
  const places = placesIn(paidWith.rest, books.places);
  const tenants = tenantsIn(places.rest, books.leases);
  const day = dayIn(tenants.rest, books.today, lean);
  const amount = amountIn(day.rest);
  const spots = places.value.map(
    ({ place, unitId }): Where => ({ clusterId: place.clusterId, propertyId: place.propertyId, unitId }),
  );
  return {
    typed: typed.trim(),
    books,
    picked,
    day: day.value,
    amount: amount.value,
    paidWith: paidWith.value,
    spots,
    tenants: currentOf(tenants.value, spots, books.today),
    rest: amount.rest,
    sides: [amount.before, amount.after],
  };
}

/** One lease for the same people, the one that runs. Who is late comes first. */
function currentOf(leases: Lease[], spots: Where[], today: string): Lease[] {
  const near = leases.filter((lease) => spots.some((spot) => isAt(lease, spot)));
  const order = (lease: Lease) => (isRunning(lease, today) ? 2 : 0) + (lease.isLate ? 1 : 0);
  const best = (near.length > 0 ? near : leases).toSorted((a, b) => order(b) - order(a));
  const isFirst = (lease: Lease, i: number) =>
    best.findIndex((other) => namesOf(other.tenants) === namesOf(lease.tenants)) === i;
  return best.filter(isFirst);
}

const isAt = (lease: Lease, { propertyId, unitId }: Where): boolean =>
  lease.propertyId === propertyId && (unitId === null || lease.unitId === null || lease.unitId === unitId);

/** Whoever lives where the words say. */
export const livingAt = ({ books, spots }: Heard): Lease[] =>
  books.leases.filter(
    (lease) => isRunning(lease, books.today) && spots.length === 1 && spots.some((spot) => isAt(lease, spot)),
  );

/** The one that the words name, the one that the person chose, or the only one there is. */
export function whereOf({ picked, spots, tenants, books }: Heard, isWithUnits: boolean) {
  const lived = tenants
    .slice(0, 1)
    .map(({ clusterId, propertyId, unitId }) => ({ clusterId, propertyId, unitId }));
  const only = books.places.length === 1 ? books.places : [];
  const all = [
    spots,
    lived,
    only.map(({ clusterId, propertyId }): Where => ({ clusterId, propertyId, unitId: null })),
  ].find((some) => some.length > 0);
  const fitting = (all ?? []).filter(
    (one, i, some) => isWithUnits || some.findIndex(({ propertyId }) => propertyId === one.propertyId) === i,
  );
  const [first] = fitting;
  const isSure = first !== undefined && fitting.length === 1;
  return { where: isSure ? first : (picked.where ?? null), isSure, spots: isSure ? [] : fitting };
}
