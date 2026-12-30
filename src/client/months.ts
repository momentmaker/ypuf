import { monthsAfter } from '../shared/dates.ts';
import { longDay } from '../shared/format.ts';
import { dollars, fromCents, toCents } from '../shared/money.ts';
import type { Lease, LeaseDetail } from '../shared/records.ts';
import { partsOf, type RentTerms, rentLines } from '../shared/rent.ts';
import type { RentState } from '../shared/rent-history.ts';
import { t } from '../shared/translate.ts';

export interface LeaseMonth {
  /** The day its rent is due. */
  on: string;
  state: RentState | 'to_come';
  amount: string;
  /** What isn't in yet. */
  open: string;
  paidOn: string | null;
}

export const LOOKS: Record<LeaseMonth['state'], string> = {
  on_time: t`On time`,
  paid_late: t`Late, but paid`,
  open: t`Not in yet`,
  late: t`Late`,
  to_come: t`To come`,
};

/** A year. More would make the windows too small to press. */
const MOST = 12;
const ALWAYS_TO_COME = 3;

type Asking = Pick<
  Lease,
  | 'startsOn'
  | 'endsOn'
  | 'movedOutOn'
  | 'renewsId'
  | 'rent'
  | 'firstRent'
  | 'lastRent'
  | 'dueDay'
  | 'countFrom'
  | 'graceDays'
  | 'nextRentOn'
>;

type Told = Asking & Pick<LeaseDetail, 'leftOn' | 'lastRents' | 'ledger'>;

const centsOf = (amount: string | null): number | null => (amount === null ? null : toCents(amount));

/** The same rules that the ledger goes by, so a month never says something else than the statement will. */
function termsOf(lease: Asking, lastDay: string | null): RentTerms {
  const { startsOn, endsOn, movedOutOn, renewsId, rent, firstRent, lastRent, ...terms } = lease;
  const { dueDay, countFrom, graceDays } = terms;
  const stay = { startsOn, endsOn, movedOutOn, isRenewal: renewsId !== null };
  const parts = partsOf({ ...stay, dueDay, firstCents: centsOf(firstRent), lastCents: centsOf(lastRent) });
  return { rentCents: toCents(rent), dueDay, countFrom, graceDays, lastDay, parts };
}

/** What comes due on the next rent day. It's less than the rent when they move in or out during a month. */
export function nextRentCents(lease: Asking): number {
  const { nextRentOn } = lease;
  if (nextRentOn === null) return 0;
  return rentLines(termsOf(lease, null), nextRentOn).find(({ on }) => on === nextRentOn)?.cents ?? 0;
}

function pastOf({ lastRents, ledger }: Told): LeaseMonth[] {
  const lines = new Map(ledger.flatMap((line) => (line.kind === 'rent' ? [[line.on, line]] : [])));
  return lastRents.map(({ on, state, paidOn }) => {
    const { amount = '0.00', paid = '0.00' } = lines.get(on) ?? {};
    return { on, state, amount, open: fromCents(toCents(amount) - toCents(paid)), paidOn };
  });
}

/** The day after which no rent of this lease comes due. Null when nobody knows. */
const lastDayOf = ({ endsOn, leftOn }: Told): string | null =>
  [leftOn, endsOn].filter((day) => day !== null).toSorted()[0] ?? null;

function toComeOf(lease: Told): LeaseMonth[] {
  const { nextRentOn } = lease;
  const last = lastDayOf(lease);
  if (nextRentOn === null || last === null) return [];
  return rentLines(termsOf(lease, last), monthsAfter(nextRentOn, MOST))
    .filter(({ on }) => on >= nextRentOn)
    .slice(0, MOST)
    .map(({ on, cents }) => {
      const amount = fromCents(cents);
      return { on, state: 'to_come', amount, open: amount, paidOn: null };
    });
}

/** The year around today: how each rent came in, and what is still to come while the lease goes on. */
export function monthsOf(lease: Told): LeaseMonth[] {
  const [past, toCome] = [pastOf(lease), toComeOf(lease)];
  const next = toCome.slice(0, Math.max(ALWAYS_TO_COME, MOST - past.length));
  return [...past.slice(-(MOST - next.length)), ...next];
}

const isOpen = ({ state }: LeaseMonth): boolean => state === 'late' || state === 'open';

export const monthToLookAt = (months: LeaseMonth[]): LeaseMonth | null =>
  months.find(isOpen) ?? months.findLast(({ state }) => state !== 'to_come') ?? months[0] ?? null;

export function monthWords({ on, state, amount, open, paidOn }: LeaseMonth, today: string): string {
  const due = longDay(on, today);
  if (state === 'to_come') return t`${dollars(amount)} is due ${due}.`;
  if (state === 'late') return t`${dollars(open)} is late. It was due ${due}.`;
  if (state === 'open') return t`${dollars(open)} isn’t in yet. It was due ${due}.`;
  if (paidOn === null) return t`${dollars(amount)} is in.`;
  const cameIn = t`${dollars(amount)} came in on ${longDay(paidOn, today)}.`;
  return state === 'paid_late' ? t`${cameIn} It was due ${due}.` : cameIn;
}
