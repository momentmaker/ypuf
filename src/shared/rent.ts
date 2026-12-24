import { daysAfter } from './dates.ts';

export const RENT_ENTRY_KINDS = ['payment', 'late_fee', 'charge', 'credit'] as const;

export type RentEntryKind = (typeof RENT_ENTRY_KINDS)[number];

/** What a lease says about rent. Amounts are cents. */
export interface RentTerms {
  rentCents: number;
  dueDay: number;
  /** The first rent that counts. */
  countFrom: string;
  graceDays: number;
  /** The last day rent can come due. Null while the tenant stays, even past the end of the lease. */
  lastDay: string | null;
}

export interface LedgerEntry {
  kind: RentEntryKind;
  on: string;
  cents: number;
}

/** One thing the tenant owes or owed, and how much of it is paid. */
export interface OwedLine {
  kind: 'rent' | 'late_fee' | 'charge';
  on: string;
  cents: number;
  paidCents: number;
}

export interface Standing {
  /** Oldest first. Payments go to the oldest line that is still open. */
  owed: OwedLine[];
  /** Negative when the tenant is ahead. */
  balanceCents: number;
  /** The day the oldest open line came due. */
  openSince: string | null;
  isLate: boolean;
}

/** Every day rent comes due, up to and including `until`. */
export function rentDays({ dueDay, countFrom, lastDay }: RentTerms, until: string): string[] {
  const end = lastDay !== null && lastDay < until ? lastDay : until;
  const days: string[] = [];
  let year = Number(countFrom.slice(0, 4));
  let month = Number(countFrom.slice(5, 7));
  while (true) {
    const day = `${year}-${String(month).padStart(2, '0')}-${String(dueDay).padStart(2, '0')}`;
    if (day > end) return days;
    if (day >= countFrom) days.push(day);
    year += Math.floor(month / 12);
    month = (month % 12) + 1;
  }
}

export function nextRentDay(terms: RentTerms, today: string): string | null {
  return rentDays(terms, daysAfter(today, 62)).find((day) => day > today) ?? null;
}

const isOwed = (entry: LedgerEntry): entry is LedgerEntry & { kind: 'late_fee' | 'charge' } =>
  entry.kind === 'late_fee' || entry.kind === 'charge';

export function standingOf(terms: RentTerms, entries: LedgerEntry[], today: string): Standing {
  const lines: Omit<OwedLine, 'paidCents'>[] = [
    ...rentDays(terms, today).map((on) => ({ kind: 'rent' as const, on, cents: terms.rentCents })),
    ...entries.filter(isOwed).filter(({ on }) => on <= today),
  ];
  let money = entries.filter((entry) => !isOwed(entry)).reduce((sum, { cents }) => sum + cents, 0);
  const owed = lines
    .toSorted((a, b) => a.on.localeCompare(b.on))
    .map(({ kind, on, cents }): OwedLine => {
      const paidCents = Math.min(money, cents);
      money -= paidCents;
      return { kind, on, cents, paidCents };
    });
  const open = owed.filter(({ cents, paidCents }) => paidCents < cents);
  const openSince = open[0]?.on ?? null;
  return {
    owed,
    balanceCents: open.reduce((sum, { cents, paidCents }) => sum + cents - paidCents, 0) - money,
    openSince,
    isLate: openSince !== null && daysAfter(openSince, terms.graceDays) < today,
  };
}
