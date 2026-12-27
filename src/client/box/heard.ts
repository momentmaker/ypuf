import type { CategoryId } from '../../shared/categories.ts';
import type { Bill, Expense, ExpenseName, Lease } from '../../shared/records.ts';
import { isRunning, namesOf } from '../rent.ts';
import { dayIn, type Lean, someTimeIn } from './days.ts';
import { type Place, placesIn, tenantsIn } from './named.ts';
import { asTyped, MARK, unmarked, withNames } from './piece.ts';
import { amountIn, paidWithIn } from './prices.ts';
import { afterPaidTo, isMoveAhead, shapeOf } from './shape.ts';
import { ARRIVED, DONE, DUE, isBroken, LATER } from './vocabulary.ts';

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

/** Somebody's words, with everything that ypuf knows found in them. */
export interface Heard {
  typed: string;
  books: Books;
  picked: Picked;
  /** The sentence in its order, for what has to be understood word for word. */
  shape: string;
  day: string | null;
  /** The second one, as in "gave notice yesterday, leaving January 31". */
  laterDay: string | null;
  /** Such as last week, which is no day. */
  isSomeTime: boolean;
  /** Something to pay, and not something that's paid. */
  isDue: boolean;
  isDone: boolean;
  /** Something that didn't happen yet, maybe next to something that did. */
  isLater: boolean;
  amount: string | null;
  /** False when the number could also be a year. */
  isPrice: boolean;
  paidWith: string | null;
  spots: Where[];
  tenants: Lease[];
  /** All of them are the one person that the words name, and live where the words say. */
  isOneTenant: boolean;
  /** What's left once those are out. */
  rest: string;
  /** The same, on each side of the amount. */
  sides: [string, string];
  /** The same, with its number. */
  counted: string;
  /** What comes after "paid Marcus 50", such as "mowing". */
  paidFor: string;
}

/** "Paid HOA, due 1/3" is about a bill that's paid, so its day says nothing about when. */
function withoutDue(words: string, today: string): string {
  const [before = '', ...after] = words.split(DUE);
  return `${before} ${dayIn(after.join(' '), today, 'next').rest}`.trim();
}

/** More than this many of something aren't broken at once. */
const MOST_THINGS = 99;

export function hear(said: string, books: Books, picked: Picked): Heard {
  const typed = asTyped(said);
  const { today } = books;
  const stores = books.past.flatMap(({ vendor }) => vendor ?? []);
  const isDone = DONE.test(typed);
  const isDue = !isDone && (DUE.test(typed) || ARRIVED.test(typed));
  const way = paidWithIn(DUE.test(typed) && isDone ? withoutDue(typed, today) : typed);
  const places = placesIn(way.rest, books.places, stores);
  const people = tenantsIn(places.rest, books.leases, stores);
  // Without the names, because somebody can be called Will.
  const isLater = LATER.test(people.rest);
  const isAhead = isMoveAhead(shapeOf(people.rest));
  const lean: Lean = isDue ? 'due' : (isLater && !isDone) || isAhead ? 'next' : 'past';
  const day = dayIn(people.rest, today, lean);
  const someTime = someTimeIn(day.rest);
  const later = dayIn(someTime.rest, today, 'next', MARK.laterDay);
  const price = amountIn(someTime.rest, stores);
  // "2 windows are broken" says how many.
  const isCount = !price.isClear && !isDone && Number(price.value) <= MOST_THINGS && isBroken(typed);
  const amount = isCount ? { ...price, value: null, rest: someTime.rest } : price;
  // "Paid January 1 rent" says which rent it was, and "paid, back on Friday" when somebody comes.
  const isOtherDay = isDone && !isAhead && day.value !== null && (day.value > today || isLater);
  const spots = places.value.map(
    ({ place, unitId }): Where => ({ clusterId: place.clusterId, propertyId: place.propertyId, unitId }),
  );
  const words = withNames(amount.rest, people.names);
  const [before = '', after = ''] = words.split(MARK.amount);
  return {
    typed,
    books,
    picked,
    shape: shapeOf(later.value === null ? amount.rest : amountIn(later.rest, stores).rest),
    day: isOtherDay ? null : day.value,
    laterDay: later.value,
    isSomeTime: isOtherDay || (day.value === null && someTime.value),
    isDue,
    isDone,
    isLater,
    amount: amount.value,
    isPrice: price.isClear,
    paidWith: way.value,
    spots,
    tenants: currentOf(people.value, spots, today),
    isOneTenant:
      people.isOnePerson &&
      (spots.length === 0 ||
        people.value.length === 0 ||
        people.value.some((lease) => spots.some((spot) => isAt(lease, spot)))),
    rest: unmarked(words),
    sides: [unmarked(before), unmarked(after)],
    counted: unmarked(withNames(someTime.rest, people.names)),
    paidFor: unmarked(withNames(afterPaidTo(amount.rest), people.names.slice(1))),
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
