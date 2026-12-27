import type { CategoryId } from '../../shared/categories.ts';
import type { Bill, Expense, ExpenseName, Lease } from '../../shared/records.ts';
import { isRunning, namesOf } from '../rent.ts';
import { dayIn, type Lean, someTimeIn } from './days.ts';
import { type Place, placesIn, tenantsIn } from './named.ts';
import { amountIn, paidWithIn } from './prices.ts';
import { DONE, DUE, LATER, WILL_MOVE } from './vocabulary.ts';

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
  /** Such as last week, which is no day. */
  isSomeTime: boolean;
  /** Something to pay, and not something that's paid. */
  isDue: boolean;
  isDone: boolean;
  /** Something that didn't happen yet, maybe next to something that did. */
  isLater: boolean;
  amount: string | null;
  /** False when the number could also be how many, or a year. */
  isPrice: boolean;
  paidWith: string | null;
  spots: Where[];
  tenants: Lease[];
  /** All of them are the one person that the words name, and live where the words say. */
  isOneTenant: boolean;
  /** What's left once those are out. */
  rest: string;
  /** The same, with its number. */
  counted: string;
  /** The same, on each side of the amount. */
  sides: [string, string];
}

/** "Paid HOA, due 1/3" is about a bill that's paid, so its day says nothing about when. */
function withoutDue(words: string, today: string): string {
  const [before = '', ...after] = words.split(DUE);
  return `${before} ${dayIn(after.join(' '), today, 'next').rest}`.trim();
}

export function hear(typed: string, books: Books, picked: Picked): Heard {
  const { today } = books;
  const stores = books.past.flatMap(({ vendor }) => vendor ?? []);
  const isDone = DONE.test(typed);
  const isDue = DUE.test(typed) && !isDone;
  const paidWith = paidWithIn(DUE.test(typed) && isDone ? withoutDue(typed, today) : typed.trim());
  const places = placesIn(paidWith.rest, books.places, stores);
  const tenants = tenantsIn(places.rest, books.leases, stores);
  const isAboutHome = tenants.value.length > 0 || places.value.length > 0;
  // Without the names, because somebody can be called Will.
  const isLater = LATER.test(tenants.rest);
  const isMoving = isAboutHome && WILL_MOVE.test(typed);
  const lean: Lean = isDue ? 'due' : isLater || isMoving ? 'next' : 'past';
  const day = dayIn(tenants.rest, today, lean);
  const someTime = someTimeIn(day.rest);
  const amount = amountIn(someTime.rest);
  // "Paid January 1 rent" says which rent it was, and not when.
  const isOtherDay = isDone && !isMoving && day.value !== null && day.value > today;
  const spots = places.value.map(
    ({ place, unitId }): Where => ({ clusterId: place.clusterId, propertyId: place.propertyId, unitId }),
  );
  return {
    typed: typed.trim(),
    books,
    picked,
    day: isOtherDay ? null : day.value,
    isSomeTime: isOtherDay || (day.value === null && someTime.value),
    isDue,
    isDone,
    isLater,
    amount: amount.value,
    isPrice: amount.isClear,
    counted: someTime.rest,
    paidWith: paidWith.value,
    spots,
    tenants: currentOf(tenants.value, spots, today),
    isOneTenant:
      tenants.isOnePerson &&
      (spots.length === 0 ||
        tenants.value.length === 0 ||
        tenants.value.some((lease) => spots.some((spot) => isAt(lease, spot)))),
    rest: amount.rest,
    sides: [amount.before, amount.after],
  };
}

/** One lease for the same people in the same place, the one that runs. Who is late comes first. */
function currentOf(leases: Lease[], spots: Where[], today: string): Lease[] {
  const near = leases.filter((lease) => spots.some((spot) => isAt(lease, spot)));
  const order = (lease: Lease) => (isRunning(lease, today) ? 2 : 0) + (lease.isLate ? 1 : 0);
  const best = (near.length > 0 ? near : leases).toSorted((a, b) => order(b) - order(a));
  const isSamePeople = (one: Lease, other: Lease) => namesOf(one.tenants) === namesOf(other.tenants);
  // Somebody who moved to another home of the owner lives in the new one.
  const now = best.filter(
    (lease) =>
      isRunning(lease, today) || !best.some((other) => isRunning(other, today) && isSamePeople(lease, other)),
  );
  const isSame = (one: Lease, other: Lease) =>
    one.propertyId === other.propertyId && one.unitId === other.unitId && isSamePeople(one, other);
  return now.filter((lease, i) => now.findIndex((other) => isSame(lease, other)) === i);
}

const isAt = (lease: Lease, { propertyId, unitId }: Where): boolean =>
  lease.propertyId === propertyId && (unitId === null || lease.unitId === null || lease.unitId === unitId);

/** The day it happened. Today, unless the words say something else. */
export function whenOf({ day, isSomeTime, picked, books }: Heard): { on: string | null; isAsked: boolean } {
  if (day !== null) return { on: day, isAsked: false };
  return isSomeTime ? { on: picked.on ?? null, isAsked: true } : { on: books.today, isAsked: false };
}

/** Whoever lives where the words say. */
export const livingAt = ({ books, spots }: Heard): Lease[] =>
  books.leases.filter(
    (lease) => isRunning(lease, books.today) && spots.length === 1 && spots.some((spot) => isAt(lease, spot)),
  );

/** The one that the words name, the one that the person chose, or the only one there is. */
export function whereOf(
  { picked, spots, tenants, books }: Heard,
  isWithUnits: boolean,
): { where: Where | null; isSure: boolean; spots: Where[] } {
  const lived = tenants.map(({ clusterId, propertyId, unitId }) => ({ clusterId, propertyId, unitId }));
  const only = books.places.length === 1 ? books.places : [];
  const all = [
    spots,
    lived,
    only.map(({ clusterId, propertyId }): Where => ({ clusterId, propertyId, unitId: null })),
  ].find((some) => some.length > 0);
  // Money is for the whole place, whichever unit it was about.
  const asked = (where: Where): Where => (isWithUnits ? where : { ...where, unitId: null });
  const isSame = (one: Where, other: Where) =>
    one.clusterId === other.clusterId && one.propertyId === other.propertyId && one.unitId === other.unitId;
  const fitting = (all ?? [])
    .map(asked)
    .filter((one, i, some) => some.findIndex((other) => isSame(one, other)) === i);
  const [first] = fitting;
  if (first && fitting.length === 1) return { where: first, isSure: true, spots: [] };
  const chosen = picked.where && asked(picked.where);
  const isOffered =
    chosen &&
    (fitting.length === 0
      ? chosen.propertyId !== null || !isWithUnits
      : fitting.some((one) => isSame(one, chosen)));
  return { where: isOffered ? chosen : null, isSure: false, spots: fitting };
}
