import { monthsAfter } from '../shared/dates.ts';
import { longDay } from '../shared/format.ts';
import { dollars, fromCents, toCents } from '../shared/money.ts';
import type { LeaseDetail } from '../shared/records.ts';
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

type Told = Pick<
  LeaseDetail,
  | 'startsOn'
  | 'endsOn'
  | 'leftOn'
  | 'renewedOn'
  | 'rent'
  | 'firstRent'
  | 'lastRent'
  | 'nextRentOn'
  | 'lastRents'
  | 'ledger'
>;

function pastOf({ lastRents, ledger }: Told): LeaseMonth[] {
  const lines = new Map(ledger.flatMap((line) => (line.kind === 'rent' ? [[line.on, line]] : [])));
  return lastRents.map(({ on, state, paidOn }) => {
    const { amount = '0.00', paid = '0.00' } = lines.get(on) ?? {};
    return { on, state, amount, open: fromCents(toCents(amount) - toCents(paid)), paidOn };
  });
}

/** The day after which no rent of this lease comes due. Null when nobody knows. */
const lastDayOf = ({ endsOn, leftOn, renewedOn }: Told): string | null =>
  [leftOn, renewedOn, endsOn].filter((day) => day !== null).toSorted()[0] ?? null;

function toComeOf(lease: Told): LeaseMonth[] {
  const { nextRentOn, rent, firstRent, lastRent, startsOn } = lease;
  const last = lastDayOf(lease);
  if (nextRentOn === null || last === null) return [];
  const amountIn = (month: string) => {
    if (lastRent !== null && last.startsWith(month)) return lastRent;
    return firstRent !== null && startsOn.startsWith(month) ? firstRent : rent;
  };
  return Array.from({ length: MOST }, (_, i) => {
    const on = monthsAfter(nextRentOn, i);
    const amount = amountIn(on.slice(0, 7));
    return { on, state: 'to_come' as const, amount, open: amount, paidOn: null };
  }).filter(({ on }) => on <= last);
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
