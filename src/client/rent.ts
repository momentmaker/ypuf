import { dayName, listOf, readAmount } from '../shared/format.ts';
import { dollars, fromCents, toCents } from '../shared/money.ts';
import type { Lease, LeaseDetail, Tenant } from '../shared/records.ts';
import type { RentEntryKind } from '../shared/rent.ts';
import { ApiError } from './api.ts';

export const namesOf = (tenants: Tenant[]): string => listOf(tenants.map(({ name }) => name));

export const firstNamesOf = (tenants: Tenant[]): string =>
  listOf(tenants.map(({ name }) => name.split(' ')[0] ?? name));

/** The lease of whoever lives in a unit now. For a whole building, only when one lease covers it. */
export function leaseAt<T extends Pick<Lease, 'unitId' | 'movedOutOn'>>(
  leases: T[],
  unitId: string | null,
): T | undefined {
  const current = leases.filter(({ movedOutOn }) => movedOutOn === null);
  if (unitId === null) return current.length === 1 ? current[0] : undefined;
  return current.find((lease) => lease.unitId === unitId || lease.unitId === null);
}

/** Where the tenants stand today, in a few words. */
export function standingWords(
  { balance, openSince, isLate, nextRentOn }: Pick<Lease, 'balance' | 'openSince' | 'isLate' | 'nextRentOn'>,
  today: string,
): string {
  const cents = toCents(balance);
  if (cents > 0 && openSince !== null) {
    return `${dollars(balance)} ${isLate ? 'late' : 'open'} since ${dayName(openSince, today)}`;
  }
  const next = nextRentOn === null ? '' : `. Next rent ${dayName(nextRentOn, today)}`;
  return cents < 0 ? `${dollars(fromCents(-cents))} ahead${next}` : `Paid${next}`;
}

export function termWords({ startsOn, endsOn }: Pick<Lease, 'startsOn' | 'endsOn'>, today: string): string {
  return endsOn === null
    ? `Since ${dayName(startsOn, today)}, month to month`
    : `${dayName(startsOn, today)} to ${dayName(endsOn, today)}`;
}

const ENTRY_WORDS: Record<RentEntryKind | 'rent', string> = {
  rent: 'Rent',
  payment: 'Payment',
  late_fee: 'Late fee',
  charge: 'Charge',
  credit: 'Credit',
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
    .map(({ on, amount }) => ({ entryId: null, kind: 'rent' as const, on, amount, note: null }));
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

/** Reads an amount someone typed in a form, or says what is wrong with it. */
export function typedPrice(typed: string, what: string): string {
  const amount = readAmount(typed);
  if (amount === null || toCents(amount) < 0) {
    throw new ApiError('invalid_input', `Write the ${what} like 1850 or 1850.50.`);
  }
  return amount;
}
