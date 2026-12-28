import { daysAfter, daysBetween, monthsAfter } from './dates.ts';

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
  /** The month they moved in and the one they leave, when they don't pay for all of it. */
  parts: PartMonth[];
}

/** Some days of one month, with the first and the last. */
export interface RentDays {
  from: string;
  through: string;
}

export interface PartMonth extends RentDays {
  /** The day it is due. */
  on: string;
  cents: number;
}

export interface RentLine {
  on: string;
  cents: number;
  /** Null for a whole month. */
  days: RentDays | null;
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
  days: RentDays | null;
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

const monthOf = (day: string): string => day.slice(0, 7);
const endOfMonth = (day: string): string => monthsAfter(day, 0, 31);
const isFirst = (day: string): boolean => day.endsWith('-01');
const earlier = (one: string, other: string): string => [one, other].toSorted()[0] ?? one;
export const isLastOfMonth = (day: string): boolean => day === endOfMonth(day);

const isSameMonth = (one: string | undefined, other: string): boolean =>
  one !== undefined && monthOf(one) === monthOf(other);
const dayIn = (month: string, day: number): string => `${month}-${String(day).padStart(2, '0')}`;

export interface Stay {
  startsOn: string;
  endsOn: string | null;
  movedOutOn: string | null;
  isRenewal: boolean;
}

/** The days that new tenants pay for in the month they move in. Null when it's all of it. */
export const firstPart = ({ startsOn, isRenewal }: Stay): RentDays | null =>
  isRenewal || isFirst(startsOn) ? null : { from: startsOn, through: endOfMonth(startsOn) };

/** The days that they pay for in the month they leave, up to the end of the lease. Null when leaving changes nothing. */
export function lastPart({ startsOn, endsOn, movedOutOn, isRenewal }: Stay): RentDays | null {
  if (movedOutOn === null || movedOutOn < startsOn || isLastOfMonth(movedOutOn)) return null;
  const isAlsoFirst = isSameMonth(startsOn, movedOutOn);
  // The lease before it asks for that month.
  if (isAlsoFirst && isRenewal && !isFirst(startsOn)) return null;
  const until = endsOn !== null && endsOn > movedOutOn ? endsOn : movedOutOn;
  const end = endOfMonth(movedOutOn);
  return { from: isAlsoFirst ? startsOn : `${monthOf(movedOutOn)}-01`, through: earlier(until, end) };
}

/** What these days of a month come to, rounded to a cent. */
export function shareOf(rentCents: number, { from, through }: RentDays): number {
  const daysInMonth = Number(endOfMonth(from).slice(8));
  return Math.round((rentCents * (daysBetween(from, through) + 1)) / daysInMonth);
}

type Asked = Pick<RentTerms, 'rentCents' | 'dueDay'>;

/** What the first and the last month come to by days. Null for one that is asked for like any other. */
export function usualParts(
  stay: Stay,
  { rentCents, dueDay }: Asked,
): { first: number | null; last: number | null } {
  const [first, last] = [firstPart(stay), lastPart(stay)];
  return {
    first: first && shareOf(rentCents, first),
    last: last && !isLastOfMonth(last.through) ? shareOf(rentCents, last) : wholeLastMonth(),
  };

  /** The usual day never comes when they leave before it, but they owe the month if their lease runs on. */
  function wholeLastMonth(): number | null {
    const { movedOutOn } = stay;
    if (last === null || movedOutOn === null || isSameMonth(first?.from, movedOutOn)) return null;
    return dayIn(monthOf(movedOutOn), dueDay) > movedOutOn ? rentCents : null;
  }
}

/**
 * The first rent to count once the first day is corrected. Books that began with the lease still do, but not with a
 * month before the one that they or today are in. Whatever came earlier counts as settled.
 */
export function movedCountFrom(
  { startsOn, countFrom }: { startsOn: string; countFrom: string },
  newStart: string,
  today: string,
): string {
  if (countFrom !== startsOn) return countFrom;
  const earliest = `${monthOf(earlier(countFrom, today))}-01`;
  return newStart > earliest ? newStart : earliest;
}

interface AskedFor extends Stay {
  dueDay: number;
  /** What the owner asks for in the month they moved in. Null for a whole month. */
  firstCents: number | null;
  /** The same for the month they leave. */
  lastCents: number | null;
}

/** The first one is due on the day they move in. The last one is due on the usual day, or when they leave before it. */
export function partsOf(stay: AskedFor): PartMonth[] {
  const { movedOutOn, dueDay, firstCents, lastCents } = stay;
  const [first, last] = [firstPart(stay), lastPart(stay)];
  const parts: PartMonth[] = [];
  if (first && firstCents !== null) parts.push({ ...first, on: first.from, cents: firstCents });
  if (last && movedOutOn !== null && lastCents !== null) {
    const usual = dayIn(monthOf(movedOutOn), dueDay);
    parts.push({
      from: last.from,
      through: isLastOfMonth(last.through) ? movedOutOn : last.through,
      on: first && isSameMonth(first.from, movedOutOn) ? first.from : earlier(usual, movedOutOn),
      cents: lastCents,
    });
  }
  return parts;
}

/** All rent that came due, up to and including `until`. */
export function rentLines(terms: RentTerms, until: string): RentLine[] {
  const { rentCents, dueDay, countFrom, lastDay, parts } = terms;
  const end = lastDay !== null && lastDay < until ? lastDay : until;
  const lines: RentLine[] = [];
  for (let first = `${monthOf(countFrom)}-01`; first <= end; first = monthsAfter(first, 1)) {
    const month = monthOf(first);
    const part = parts.findLast(({ from }) => monthOf(from) === month);
    const { on, cents } = part ?? { on: dayIn(month, dueDay), cents: rentCents };
    if (on < countFrom || on > end || cents === 0) continue;
    lines.push({ on, cents, days: part && cents !== rentCents ? daysOf(part) : null });
  }
  return lines;
}

const daysOf = ({ from, through }: RentDays): RentDays => ({ from, through });

export function nextRentDay(terms: RentTerms, today: string): string | null {
  return rentLines(terms, daysAfter(today, 62)).find(({ on }) => on > today)?.on ?? null;
}

const isOwed = (entry: LedgerEntry): entry is LedgerEntry & { kind: 'late_fee' | 'charge' } =>
  entry.kind === 'late_fee' || entry.kind === 'charge';

export function standingOf(terms: RentTerms, entries: LedgerEntry[], today: string): Standing {
  const lines: Omit<OwedLine, 'paidCents'>[] = [
    ...rentLines(terms, today).map((line) => ({ kind: 'rent' as const, ...line })),
    ...entries
      .filter(isOwed)
      .filter(({ on }) => on <= today)
      .map((entry) => ({ ...entry, days: null })),
  ];
  let money = entries.filter((entry) => !isOwed(entry)).reduce((sum, { cents }) => sum + cents, 0);
  const owed = lines
    .toSorted((a, b) => a.on.localeCompare(b.on))
    .map(({ kind, on, cents, days }): OwedLine => {
      const paidCents = Math.min(money, cents);
      money -= paidCents;
      return { kind, on, cents, paidCents, days };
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
