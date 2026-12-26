import { daysAfter } from './dates.ts';
import { dayOf } from './format.ts';
import type { Need } from './home.ts';
import { HOME_TIME_ZONE } from './report.ts';

/** Long enough to pay it, and short enough to be done with it. */
const BILL_DAYS = 7;
/** A property tax bill can take a transfer between accounts. */
const TAX_BILL_DAYS = 14;
const DEPOSIT_DAYS = 14;
const PROTEST_DAYS = 30;
const HEARING_DAYS = 7;
/** After a reminder, tenants get this long to pay. */
const REMINDED_DAYS = 3;
/** A new receipt is still in a pocket or an inbox. An old one only matters for the tax return. */
const NEW_RECEIPT_DAYS = 3;
const TAX_TIME = { from: '01-02', until: '04-15' };

const receiptDay = (spentOn: string, today: string): string => {
  const [year, day] = [Number(today.slice(0, 4)), today.slice(5)];
  if (spentOn >= daysAfter(today, -NEW_RECEIPT_DAYS)) return today;
  if (day < TAX_TIME.from) return `${year}-${TAX_TIME.from}`;
  return day <= TAX_TIME.until ? today : `${year + 1}-${TAX_TIME.from}`;
};

/** The day from which it needs the owner, as a rule. */
function dayToAsk(need: Need, today: string): string {
  switch (need.kind) {
    case 'bill':
      return daysAfter(need.due, need.category === 'taxes' ? -TAX_BILL_DAYS : -BILL_DAYS);
    case 'receipt':
      return receiptDay(need.spentOn, today);
    case 'rent': {
      const { lastSentAt = null } = need.reminder ?? {};
      return lastSentAt === null ? today : daysAfter(dayOf(lastSentAt, HOME_TIME_ZONE), REMINDED_DAYS);
    }
    case 'deadline':
      if (need.due === null) return today;
      if (need.about === 'deposit') return daysAfter(need.due, -DEPOSIT_DAYS);
      return need.about === 'notice' ? need.due : today;
    case 'protest':
      return need.due === null ? today : daysAfter(need.due, -PROTEST_DAYS);
    case 'hearing':
      return need.due === null ? today : daysAfter(need.due, -HEARING_DAYS);
    default:
      return today;
  }
}

/** A question from an AI runs out at a moment. This leaves the owner at least half a day for it. */
const HALF_A_DAY_MS = 12 * 3_600_000;

/** It can't wait past this day, because the law sets it, or because it's gone after. Null when it's up to the owner. */
function lastDay(need: Need): string | null {
  if (need.kind === 'request') {
    return dayOf(new Date(Date.parse(need.due) - HALF_A_DAY_MS).toISOString(), HOME_TIME_ZONE);
  }
  const isLaw =
    need.kind === 'application' ||
    need.kind === 'protest' ||
    need.kind === 'hearing' ||
    (need.kind === 'deadline' && (need.about === 'deposit' || need.about === 'rekey'));
  return isLaw ? need.due : null;
}

/** The day that ypuf brings it up, by its own rules and by what the owner said. Null when that is now. */
export function waitsUntil(need: Need, today: string, putOffUntil: string | null): string | null {
  const last = lastDay(need);
  const said = putOffUntil !== null && last !== null && putOffUntil > last ? last : putOffUntil;
  const day = [dayToAsk(need, today), said ?? today].toSorted().at(-1) ?? today;
  return day > today ? day : null;
}

const SOON_DAYS = 14;
const LATER_DAYS = 7;

/** Tomorrow, or in a week when there is plenty of time. Null once its last day is here. */
export function putOffTo(need: Need, today: string): string | null {
  const last = lastDay(need);
  if (last !== null && last <= today) return null;
  const { due } = need;
  const hasTime = due !== null && due.slice(0, 10) > daysAfter(today, SOON_DAYS);
  return daysAfter(today, hasTime ? LATER_DAYS : 1);
}
