import { homeAt } from '../shared/address.ts';
import { readAmount } from '../shared/format.ts';
import { LEASE_FIELDS, type LeaseField, type LeaseRead } from '../shared/lease-reading.ts';
import { fromCents, toCents } from '../shared/money.ts';
import type { Lease, Tenant } from '../shared/records.ts';
import {
  firstPart,
  isLastOfMonth,
  lastPart,
  movedCountFrom,
  type RentDays,
  shareOf,
  usualParts,
} from '../shared/rent.ts';
import type { Doubt } from './receipt-draft.ts';
import { typedPrice } from './rent.ts';

const USUAL_GRACE_DAYS = 3;

export interface TypedTenant {
  key: string;
  name: string;
  email: string;
  phone: string;
}

/** A lease as it is being typed. Empty text means not filled in. */
export interface TypedLease {
  tenants: TypedTenant[];
  startsOn: string;
  endsOn: string;
  rent: string;
  /** For the month they move in, when that isn't a whole one. Empty for their share by days. */
  firstRent: string;
  dueDay: string;
  graceDays: string;
  deposit: string;
  rekeyedOn: string;
  notes: string;
}

export const newTenant = (): TypedTenant => ({ key: crypto.randomUUID(), name: '', email: '', phone: '' });

export const emptyLease = (): TypedLease => ({
  tenants: [newTenant()],
  startsOn: '',
  endsOn: '',
  rent: '',
  firstRent: '',
  dueDay: '1',
  graceDays: String(USUAL_GRACE_DAYS),
  deposit: '',
  rekeyedOn: '',
  notes: '',
});

/** A part of a month, and what it comes to by days. */
export interface PartOfMonth {
  days: RentDays;
  amount: string;
}

const rentIn = (typed: string): number => toCents(readAmount(typed) ?? '0');

/** The month that new tenants move in, once the form says when and for how much. Null when it's a whole one. */
export function firstMonth({ startsOn, rent }: Pick<TypedLease, 'startsOn' | 'rent'>): PartOfMonth | null {
  const cents = rentIn(rent);
  if (startsOn === '' || cents <= 0) return null;
  const days = firstPart({ startsOn, endsOn: null, movedOutOn: null, isRenewal: false });
  return days && { days, amount: fromCents(shareOf(cents, days)) };
}

/** The month that tenants leave. They owe the rest of it, too, when their lease runs on. Null when nothing changes. */
export function lastMonth(
  lease: Pick<Lease, 'startsOn' | 'endsOn' | 'renewsId' | 'rent' | 'firstRent' | 'dueDay' | 'countFrom'>,
  movedOutOn: string,
): (PartOfMonth & { runsOn: boolean }) | null {
  if (movedOutOn === '' || movedOutOn < lease.countFrom) return null;
  const stay = { ...lease, movedOutOn, isRenewal: lease.renewsId !== null };
  const days = lastPart(stay);
  if (!days) return null;
  const isAlsoFirst = firstPart(stay)?.from === days.from;
  if (isAlsoFirst && lease.firstRent === null) return null;
  const { last } = usualParts(stay, { rentCents: toCents(lease.rent), dueDay: lease.dueDay });
  const whole = isAlsoFirst && lease.firstRent !== null ? lease.firstRent : lease.rent;
  return {
    days,
    amount: last === null ? whole : fromCents(last),
    runsOn: isLastOfMonth(days.through),
  };
}

const usualFirstRent = (lease: Lease): string | null => firstMonth(lease)?.amount ?? null;

export const typedLease = (lease: Lease): TypedLease => ({
  tenants: lease.tenants.map(({ name, email, phone }) => ({
    ...newTenant(),
    name,
    email: email ?? '',
    phone: phone ?? '',
  })),
  startsOn: lease.startsOn,
  endsOn: lease.endsOn ?? '',
  rent: lease.rent,
  firstRent: lease.firstRent === usualFirstRent(lease) ? '' : (lease.firstRent ?? ''),
  dueDay: String(lease.dueDay),
  graceDays: String(lease.graceDays),
  deposit: lease.deposit === '0.00' ? '' : lease.deposit,
  rekeyedOn: lease.rekeyedOn ?? '',
  notes: lease.notes ?? '',
});

/** Whether these books ask for the month they moved in. Older ones don't, until somebody corrects the first day. */
export const asksForFirstMonth = (
  lease: Lease,
  { startsOn }: Pick<TypedLease, 'startsOn'>,
  today: string,
): boolean =>
  startsOn !== '' &&
  lease.renewsId === null &&
  movedCountFrom(lease, startsOn, today) <= startsOn &&
  (lease.firstRent !== null || startsOn !== lease.startsOn);

/** What the form asks for in the month they move in. Nothing when that is a whole one. */
export function firstRentField(typed: TypedLease): { firstRent?: string } {
  const first = firstMonth(typed);
  if (!first) return {};
  return { firstRent: typed.firstRent.trim() === '' ? first.amount : typedPrice(typed.firstRent, 'rent') };
}

const textOrNull = (typed: string) => typed.trim() || null;

export function leaseFields(typed: TypedLease) {
  return {
    tenants: typed.tenants.map(
      ({ name, email, phone }): Tenant => ({ name, email: textOrNull(email), phone: textOrNull(phone) }),
    ),
    startsOn: typed.startsOn,
    endsOn: textOrNull(typed.endsOn),
    rent: typedPrice(typed.rent, 'rent'),
    dueDay: Number(typed.dueDay),
    graceDays: Number(typed.graceDays),
    deposit: typed.deposit.trim() === '' ? '0.00' : typedPrice(typed.deposit, 'deposit'),
    notes: textOrNull(typed.notes),
  };
}

/** What each field looks like once it's filled in from the lease. */
function toTyped(read: LeaseRead): Partial<TypedLease> {
  const { startsOn, endsOn, rent, dueDay, graceDays, deposit, notes } = read;
  const found = {
    tenants: read.tenants.map(({ name, email, phone }) => ({
      ...newTenant(),
      name,
      email: email ?? '',
      phone: phone ?? '',
    })),
    startsOn: startsOn ?? '',
    endsOn: endsOn ?? '',
    rent: rent ?? '',
    dueDay: dueDay === null ? '' : String(dueDay),
    graceDays: graceDays === null ? '' : String(graceDays),
    deposit: deposit === null || deposit === '0.00' ? '' : deposit,
    notes: notes.join('\n'),
  };
  return Object.fromEntries(Object.entries(found).filter(([, value]) => value.length > 0));
}

/** Without the keys, which only the page needs. */
const plain = (value: string | TypedTenant[]): string =>
  typeof value === 'string'
    ? value
    : JSON.stringify(value.map(({ name, email, phone }) => [name.trim(), email.trim(), phone.trim()]));

const isSame = (one: TypedLease, other: TypedLease, field: keyof TypedLease): boolean =>
  plain(one[field]) === plain(other[field]);

/** The form with nothing in it but what the lease says. */
export const asWritten = (start: TypedLease, read: LeaseRead): TypedLease => ({ ...start, ...toTyped(read) });

/**
 * Puts what the lease says into the form. `before` is how the form looked before anybody typed: empty, or as another
 * lease filled it in. Whatever somebody typed since then stays.
 */
export function fillInLease(typed: TypedLease, before: TypedLease, written: TypedLease): TypedLease {
  const fields = Object.keys(written) as (keyof TypedLease)[];
  const theirs = fields.filter((field) => !isSame(typed, before, field));
  return { ...written, ...Object.fromEntries(theirs.map((field) => [field, typed[field]])) };
}

export interface Found {
  /** Where the lease says so. */
  page?: number;
  doubt?: Doubt;
}

/** Month to month has no last day, and many leases say nothing about a deposit for a reason. */
const MAY_BE_MISSING: LeaseField[] = ['endsOn'];

/** Where each answer came from, and which to look at twice. Whatever somebody changed since is their own. */
export function foundInLease(
  typed: TypedLease,
  start: TypedLease,
  read: LeaseRead,
): Partial<Record<LeaseField, Found>> {
  const filled = toTyped(read);
  const found: Partial<Record<LeaseField, Found>> = {};
  for (const field of LEASE_FIELDS) {
    const value = filled[field];
    const page = read.pages[field];
    if (value === undefined) {
      if (!isSame(typed, start, field)) continue;
      const isNoDeposit = field === 'deposit' && read.deposit !== null;
      const mayBeEmpty = isNoDeposit || MAY_BE_MISSING.includes(field);
      if (!mayBeEmpty) found[field] = { doubt: 'missing' };
      else if (read.unsure.includes(field)) found[field] = { doubt: 'check' };
    } else if (plain(typed[field]) === plain(value)) {
      found[field] = {
        ...(page !== undefined && { page }),
        ...(read.unsure.includes(field) && { doubt: 'check' }),
      };
    }
  }
  return found;
}

type Home = { id: string; street: string; city: string; zip: string };

/** The one of their homes that the lease is for. */
export const homeInLease = <Known extends Home>(
  { street, zip }: LeaseRead,
  homes: readonly Known[],
): Known | undefined => (street === null ? undefined : homeAt({ street, zip }, homes));
