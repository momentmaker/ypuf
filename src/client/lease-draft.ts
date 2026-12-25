import { homeAt } from '../shared/address.ts';
import { LEASE_FIELDS, type LeaseField, type LeaseRead } from '../shared/lease-reading.ts';
import type { Lease, Tenant } from '../shared/records.ts';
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
  dueDay: '1',
  graceDays: String(USUAL_GRACE_DAYS),
  deposit: '',
  rekeyedOn: '',
  notes: '',
});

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
  dueDay: String(lease.dueDay),
  graceDays: String(lease.graceDays),
  deposit: lease.deposit === '0.00' ? '' : lease.deposit,
  rekeyedOn: lease.rekeyedOn ?? '',
  notes: lease.notes ?? '',
});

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

const isUntouched = (typed: TypedLease, start: TypedLease, field: keyof TypedLease): boolean =>
  plain(typed[field]) === plain(start[field]);

/** Puts what the lease says into the form. What somebody typed since `start` stays. */
export function fillInLease(typed: TypedLease, start: TypedLease, read: LeaseRead): TypedLease {
  const found = Object.entries(toTyped(read)).filter(([field]) =>
    isUntouched(typed, start, field as keyof TypedLease),
  );
  return { ...typed, ...Object.fromEntries(found) };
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
      const isMissing = isUntouched(typed, start, field) && !MAY_BE_MISSING.includes(field);
      if (isMissing && !(field === 'deposit' && read.deposit !== null)) found[field] = { doubt: 'missing' };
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
