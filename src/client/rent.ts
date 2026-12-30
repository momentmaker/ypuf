import { placeWords } from '../shared/buildings.ts';
import { daysBetween } from '../shared/dates.ts';
import { dayName, daysWords, listOf, longDay, readAmount } from '../shared/format.ts';
import { dollars, fromCents, toCents } from '../shared/money.ts';
import type { Lease, LeaseDetail, Tenant } from '../shared/records.ts';
import type { RentEntryKind } from '../shared/rent.ts';
import { MONTHS_SHOWN, type PastRent } from '../shared/rent-history.ts';
import { plural, t } from '../shared/translate.ts';
import { ApiError } from './api.ts';

export const namesOf = (tenants: Tenant[]): string => listOf(tenants.map(({ name }) => name));

type Running = Pick<Lease, 'startsOn' | 'leftOn' | 'renewedOn'>;

/** Whether its tenants moved out of the home. They can say so weeks before. */
export const hasLeft = ({ leftOn }: Pick<Lease, 'leftOn'>, today: string): boolean =>
  leftOn !== null && leftOn <= today;

/** Whether somebody lives there under it. A renewal takes over on the day it starts. */
export const isRunning = (lease: Running, today: string): boolean =>
  lease.startsOn <= today && !hasLeft(lease, today) && (lease.renewedOn === null || lease.renewedOn > today);

/** What isn't paid on any of them. Whoever is ahead doesn't pay for the others. */
export const owedIn = (leases: Pick<Lease, 'balance'>[]): string =>
  fromCents(leases.reduce((sum, { balance }) => sum + Math.max(0, toCents(balance)), 0));

type Household = Pick<Lease, 'propertyId' | 'unitId' | 'tenants'>;

/** The same for a lease and its renewal. The same name in another home is somebody else. */
export const householdOf = ({ propertyId, unitId, tenants }: Household): string =>
  JSON.stringify([propertyId, unitId, tenants.map(({ name }) => name)]);

/** The lease with what the same people still owe on their others, so that nobody who owes something looks paid up. */
export function withAllOwed(lease: Lease, leases: Lease[]): Lease {
  const isTheirs = (one: Lease) => one.id !== lease.id && householdOf(one) === householdOf(lease);
  const others = leases.filter((one) => isTheirs(one) && toCents(one.balance) > 0);
  if (others.length === 0) return lease;
  const all = [lease, ...others];
  return {
    ...lease,
    balance: owedIn(all),
    openSince: all.flatMap(({ openSince }) => openSince ?? []).toSorted()[0] ?? null,
    isLate: all.some(({ isLate }) => isLate),
  };
}

type Staying = Pick<Lease, 'propertyId' | 'unitId' | 'startsOn' | 'endsOn' | 'leftOn' | 'renewedOn'>;

/** Whose lease is in the way of a new one, as far as ypuf knows. */
export function stillThere<T extends Staying>(
  leases: T[],
  home: { propertyId: string; unitId: string | null },
  startsOn: string,
  today: string,
): T | undefined {
  return leases.find(({ propertyId, unitId, endsOn, leftOn, renewedOn, startsOn: since }) => {
    const isSameHome = propertyId === home.propertyId && (unitId === null || unitId === home.unitId);
    if (!isSameHome || startsOn === '' || since > startsOn) return false;
    if (renewedOn !== null && renewedOn <= startsOn) return false;
    if (leftOn !== null) return leftOn > startsOn;
    return endsOn === null || endsOn >= startsOn || endsOn < today;
  });
}

/** For the end of a line, once somebody said that they will leave. */
export const leavingWords = ({ leftOn }: Pick<Lease, 'leftOn'>, today: string): string =>
  leftOn !== null && leftOn > today ? t`. Moving out ${dayName(leftOn, today)}` : '';

/** Tells a renewal that hasn't started from the lease that still runs. The same people have both. */
export const leaseLabel = (
  { place, startsOn }: Pick<Lease, 'place' | 'startsOn'>,
  names: string,
  today: string,
): string =>
  [names, placeWords(place), startsOn > today && t`starts ${dayName(startsOn, today)}`]
    .filter((words) => words !== false)
    .join(t`, `);

/** The lease of whoever lives in a unit now. For a whole building, only when one lease covers it. */
export function leaseAt<T extends Running & Pick<Lease, 'unitId'>>(
  leases: T[],
  unitId: string | null,
  today: string,
): T | undefined {
  const current = leases.filter((lease) => isRunning(lease, today));
  if (unitId === null) return current.length === 1 ? current[0] : undefined;
  return current.find((lease) => lease.unitId === unitId || lease.unitId === null);
}

/** Where the deposit goes, one line for each place. Without a name only when it's for all of them. */
export function newAddressWords({
  forwardingAddress,
  newAddresses,
  tenants,
}: Pick<LeaseDetail, 'forwardingAddress' | 'newAddresses' | 'tenants'>): string[] {
  if (forwardingAddress !== null) return [forwardingAddress];
  const places = [...new Set(newAddresses.map(({ address }) => address))];
  if (places.length < 2 && newAddresses.length >= tenants.length) return places;
  return newAddresses.map(({ name, address }) => `${name}: ${address}`);
}

type Standing = Pick<Lease, 'balance' | 'openSince' | 'isLate' | 'nextRentOn' | 'startsOn' | 'leftOn'>;

/** Where the tenants stand today, in a few words. */
export function standingWords(
  { balance, openSince, isLate, nextRentOn, startsOn, leftOn }: Standing,
  today: string,
): string {
  const cents = toCents(balance);
  if (cents > 0 && openSince !== null) {
    const since = dayName(openSince, today);
    return isLate ? t`${dollars(balance)} late since ${since}` : t`${dollars(balance)} open since ${since}`;
  }
  if (cents === 0 && startsOn > today) {
    const isOff = leftOn !== null && leftOn <= startsOn;
    return isOff ? t`Never starts` : t`Starts ${dayName(startsOn, today)}`;
  }
  const next = nextRentOn === null ? '' : t`. Next rent ${dayName(nextRentOn, today)}`;
  return cents < 0 ? t`${dollars(fromCents(-cents))} ahead${next}` : t`Paid${next}`;
}

/** The same for beside an amount that somebody owes, or in its place. */
export function whenWords(
  { balance, openSince, isLate, nextRentOn, startsOn, leftOn }: Standing,
  today: string,
): string {
  const cents = toCents(balance);
  if (cents > 0 && openSince !== null) {
    return isLate
      ? t`${plural(daysBetween(openSince, today), 'day')} late`
      : t`Due since ${longDay(openSince, today)}`;
  }
  if (cents === 0 && startsOn > today) {
    const isOff = leftOn !== null && leftOn <= startsOn;
    return isOff ? t`Never starts` : t`Starts ${longDay(startsOn, today)}`;
  }
  if (cents < 0) return t`${dollars(fromCents(-cents))} ahead`;
  return nextRentOn === null ? t`Paid` : t`Next rent ${longDay(nextRentOn, today)}`;
}

/** How the last rents came in, also on the leases that this one renews. Oldest first. */
export function rentsOf(lease: Lease, all: Lease[]): PastRent[] {
  const before = all.find(({ id }) => id === lease.renewsId);
  return [...(before ? rentsOf(before, all) : []), ...lease.lastRents].slice(-MONTHS_SHOWN);
}

export function termWords({ startsOn, endsOn }: Pick<Lease, 'startsOn' | 'endsOn'>, today: string): string {
  return endsOn === null
    ? t`Since ${dayName(startsOn, today)}, month to month`
    : t`${dayName(startsOn, today)} to ${dayName(endsOn, today)}`;
}

const ENTRY_WORDS: Record<RentEntryKind | 'rent', string> = {
  rent: t`Rent`,
  payment: t`Payment`,
  late_fee: t`Late fee`,
  charge: t`Charge`,
  credit: t`Credit`,
};

export interface StatementRow {
  key: string;
  on: string;
  what: string;
  note: string | null;
  owed: string | null;
  paid: string | null;
  /** After this line. */
  balance: string;
  /** Null for rent, which follows from the lease. */
  entryId: string | null;
}

/** Everything owed and paid with a running balance, newest first, like a statement from a bank. */
export function statementOf({ ledger, entries }: Pick<LeaseDetail, 'ledger' | 'entries'>): StatementRow[] {
  const rents = ledger
    .filter(({ kind }) => kind === 'rent')
    .map(({ on, amount, days }) => ({
      entryId: null,
      kind: 'rent' as const,
      on,
      amount,
      note: days && daysWords(days),
    }));
  const isOwed = (kind: keyof typeof ENTRY_WORDS) => kind !== 'payment' && kind !== 'credit';
  let cents = 0;
  return [...rents, ...entries.map(({ id, ...entry }) => ({ entryId: id, ...entry }))]
    .toSorted((a, b) => a.on.localeCompare(b.on) || Number(isOwed(b.kind)) - Number(isOwed(a.kind)))
    .map(({ entryId, kind, on, amount, note }): StatementRow => {
      cents += isOwed(kind) ? toCents(amount) : -toCents(amount);
      return {
        key: entryId ?? `rent ${on}`,
        on,
        what: ENTRY_WORDS[kind],
        note,
        owed: isOwed(kind) ? amount : null,
        paid: isOwed(kind) ? null : amount,
        balance: fromCents(cents),
        entryId,
      };
    })
    .reverse();
}

/** What they pay once nothing is open: the part of a month that they move in, and then the usual rent. */
export const nextRent = (
  { rent, firstRent, startsOn }: Pick<Lease, 'rent' | 'firstRent' | 'startsOn'>,
  today: string,
): string => (startsOn > today && firstRent !== null && toCents(firstRent) > 0 ? firstRent : rent);

/** What somebody most likely paid: the oldest rent that is open, or the next one. */
export function nextPayment(
  lease: Pick<LeaseDetail, 'ledger' | 'rent' | 'firstRent' | 'startsOn'>,
  today: string,
): string {
  const oldest = lease.ledger.findLast(({ kind, amount, paid }) => kind === 'rent' && paid !== amount);
  return oldest ? fromCents(toCents(oldest.amount) - toCents(oldest.paid)) : nextRent(lease, today);
}

/** Reads an amount someone typed in a form, or says what is wrong with it. */
export function typedPrice(typed: string, what: string): string {
  const amount = readAmount(typed);
  if (amount === null || toCents(amount) < 0) {
    throw new ApiError('invalid_input', t`Write the ${what} like 1850 or 1850.50.`);
  }
  return amount;
}

/** One way to write an amount, so that "2150" and "$2,150.00" are the same. What isn't an amount stays as typed. */
export function plainAmount(typed: string): string {
  const amount = readAmount(typed);
  return amount === null ? typed.trim() : Number(amount).toFixed(2);
}

const howOpen = ({ isLate, balance }: Lease): number => (isLate ? 0 : toCents(balance) > 0 ? 1 : 2);

export const whoOwesFirst = (leases: Lease[]): Lease[] => leases.toSorted((a, b) => howOpen(a) - howOpen(b));

/** In an order from before. What came since then goes last. */
export function inOrder(leases: Lease[], ids: readonly string[]): Lease[] {
  const place = ({ id }: Lease) => (ids.includes(id) ? ids.indexOf(id) : ids.length);
  return leases.toSorted((a, b) => place(a) - place(b));
}
