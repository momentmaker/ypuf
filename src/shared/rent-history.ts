import { daysAfter, daysBetween } from './dates.ts';
import { type LedgerEntry, type RentDays, type RentTerms, rentLines, standingOf } from './rent.ts';

/** One line of what a judge sees: rent that came due, or money that came in. Amounts are cents. */
export interface HistoryLine {
  on: string;
  what: 'rent' | 'payment' | 'credit';
  cents: number;
  note: string | null;
  /** Which days of the month the rent is for. Null for all of them. */
  days: RentDays | null;
  /** Rent that is open after this line. Negative when they are ahead. */
  balanceCents: number;
}

export interface LateRent {
  dueOn: string;
  /** Null while it isn't paid in full. */
  paidOn: string | null;
  daysLate: number;
}

export interface RentHistory {
  lines: HistoryLine[];
  /** Rent alone, because an eviction case can't ask for fees. */
  unpaidCents: number;
  unpaidSince: string | null;
  /** The day the last of each rent came in, also when that was early. Null while some of it is open. */
  rents: { dueOn: string; cameOn: string | null }[];
  /** Every rent that came after the days of grace. */
  late: LateRent[];
  /** From when these books know. */
  countFrom: string;
}

export interface LeaseBooks {
  terms: RentTerms;
  entries: (LedgerEntry & { note: string | null })[];
}

const isMoneyIn = (
  entry: LedgerEntry & { note: string | null },
): entry is LedgerEntry & { kind: 'payment' | 'credit'; note: string | null } =>
  entry.kind === 'payment' || entry.kind === 'credit';

/**
 * Rent alone, over a lease and the ones before it. Whatever they paid counts for the rent first, so the sum never says
 * more than they owe. Rent that is due today isn't late yet, so it isn't in here.
 */
export function rentHistory(leases: readonly LeaseBooks[], today: string): RentHistory {
  const due = leases
    .flatMap(({ terms }) =>
      rentLines(terms, daysAfter(today, -1)).map((line) => ({ ...line, grace: terms.graceDays })),
    )
    .toSorted((a, b) => a.on.localeCompare(b.on));
  const paid = leases
    .flatMap(({ entries }) => entries.filter(isMoneyIn))
    .filter(({ on }) => on <= today)
    .toSorted((a, b) => a.on.localeCompare(b.on));

  let balanceCents = 0;
  const lines = [
    ...due.map(({ on, cents, days }) => ({ on, what: 'rent' as const, cents, note: null, days })),
    ...paid.map(({ on, kind, cents, note }) => ({ on, what: kind, cents, note, days: null })),
  ]
    .toSorted((a, b) => a.on.localeCompare(b.on))
    .map((line): HistoryLine => {
      balanceCents += line.what === 'rent' ? line.cents : -line.cents;
      return { ...line, balanceCents };
    });

  let needed = 0;
  const covered = due.map(({ on, cents, grace }) => {
    needed += cents;
    let sum = 0;
    const last = paid.find((one) => {
      sum += one.cents;
      return sum >= needed;
    });
    // Money that came early still pays it on the day it's due.
    return {
      dueOn: on,
      cameOn: last?.on ?? null,
      paidOn: last ? ([on, last.on].toSorted().at(-1) ?? on) : null,
      grace,
    };
  });
  return {
    lines,
    unpaidCents: Math.max(0, balanceCents),
    rents: covered.map(({ dueOn, cameOn }) => ({ dueOn, cameOn })),
    unpaidSince: covered.find(({ paidOn }) => paidOn === null)?.dueOn ?? null,
    late: covered.flatMap(({ dueOn, paidOn, grace }) => {
      const daysLate = daysBetween(dueOn, paidOn ?? today);
      return daysLate > grace ? [{ dueOn, paidOn, daysLate }] : [];
    }),
    countFrom: leases.map(({ terms }) => terms.countFrom).toSorted()[0] ?? today,
  };
}

/** Open isn't late yet, because they still have days of grace. */
export type RentState = 'on_time' | 'paid_late' | 'open' | 'late';

export interface PastRent {
  /** The day it came due. */
  on: string;
  state: RentState;
  /** The day the last of it came in. Null while some of it is open. */
  paidOn: string | null;
}

export const MONTHS_SHOWN = 12;

/** How the last rents of one lease came in, oldest first. */
export function lastRents({ terms, entries }: LeaseBooks, today: string): PastRent[] {
  const { late, rents } = rentHistory([{ terms, entries }], today);
  const cameLate = new Set(late.map(({ dueOn }) => dueOn));
  const cameOn = new Map(rents.map((one) => [one.dueOn, one.cameOn]));
  return standingOf(terms, entries, today)
    .owed.filter(({ kind }) => kind === 'rent')
    .slice(-MONTHS_SHOWN)
    .map(({ on, cents, paidCents }) => {
      if (paidCents >= cents) {
        return { on, state: cameLate.has(on) ? 'paid_late' : 'on_time', paidOn: cameOn.get(on) ?? null };
      }
      return { on, state: daysAfter(on, terms.graceDays) < today ? 'late' : 'open', paidOn: null };
    });
}

/** Whether rent was open on the morning of that day, before anything that they paid on it. */
export function owedRentOn(leases: readonly LeaseBooks[], day: string): boolean {
  const due = leases.flatMap(({ terms }) => rentLines(terms, day)).reduce((sum, { cents }) => sum + cents, 0);
  const paid = leases
    .flatMap(({ entries }) => entries.filter(isMoneyIn))
    .filter(({ on }) => on < day)
    .reduce((sum, { cents }) => sum + cents, 0);
  return due > paid;
}

/** Rule 510.6(a)(11) wants to know whether they were late before the month in which they got the notice. */
export const lateBefore = ({ late }: Pick<RentHistory, 'late'>, givenOn: string): LateRent[] =>
  late.filter(({ dueOn }) => dueOn < `${givenOn.slice(0, 7)}-01`);
