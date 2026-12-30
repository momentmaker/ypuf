import { daysBetween } from '../shared/dates.ts';
import { dayName } from '../shared/format.ts';
import { dollars } from '../shared/money.ts';
import type { PriceRange, Repair, Urgency, Verdict } from '../shared/repairs.ts';
import { t } from '../shared/translate.ts';

export const URGENCY_WORDS: Record<Urgency, string> = {
  urgent: t`It can’t wait`,
  normal: t`Soon`,
  low: t`Whenever someone gets to it`,
};

/** The same rule that lights the house's window on the home screen. */
export function needsOwner({ status, urgency, isUnseen }: Pick<Repair, 'status' | 'urgency' | 'isUnseen'>) {
  return status !== 'done' && (isUnseen || (urgency === 'urgent' && status === 'new'));
}

export interface Progress {
  words: string;
  /** The day they were due has gone by, and nobody said it's done. */
  isLate: boolean;
}

type Progressing = Pick<Repair, 'urgency' | 'scheduledOn' | 'doneOn' | 'vendor'>;

export function progressOf({ urgency, scheduledOn, doneOn, vendor }: Progressing, today: string): Progress {
  if (doneOn !== null) return { words: t`Fixed ${dayName(doneOn, today)}`, isLate: false };
  if (scheduledOn === null) {
    return { words: urgency === 'urgent' ? t`Nobody is coming yet` : t`Not scheduled yet`, isLate: false };
  }
  const who = vendor ?? t`Someone`;
  if (scheduledOn < today) return { words: t`${who} was due ${dayName(scheduledOn, today)}`, isLate: true };
  if (scheduledOn === today) return { words: t`${who} comes today`, isLate: false };
  return { words: t`${who} comes ${dayName(scheduledOn, today)}`, isLate: false };
}

const DAYS_ON_THE_ROAD = 14;

/** How far whoever fixes it has come, from 0 to 1 at the door. Null while nobody is coming. */
export function wayThere({ scheduledOn }: Pick<Repair, 'scheduledOn'>, today: string): number | null {
  if (scheduledOn === null) return null;
  const days = Math.min(DAYS_ON_THE_ROAD, Math.max(0, daysBetween(today, scheduledOn)));
  return 1 - days / DAYS_ON_THE_ROAD;
}

/** What to do about it now. Null when somebody is on the way, and when it's fixed. */
export function nextStep(
  { status, isUnseen, scheduledOn }: Pick<Repair, 'status' | 'isUnseen' | 'scheduledOn'>,
  today: string,
): 'see' | 'visit' | 'done' | null {
  if (status === 'done') return null;
  if (isUnseen) return 'see';
  if (scheduledOn === null) return 'visit';
  return scheduledOn <= today ? 'done' : null;
}

export function toldWords({
  reportedBy,
  isFromSticker,
}: Pick<Repair, 'reportedBy' | 'isFromSticker'>): string {
  if (reportedBy) return t`${reportedBy} told you`;
  return isFromSticker ? t`Somebody scanned the sticker` : t`On your list`;
}

/** Parts of a repair's page that open when a link leads there. */
export const AT_VISIT = 'visit';
export const AT_DONE = 'done';

const EMAIL = /^[\w.+-]+@[\w-]+(\.[\w-]+)+$/;
const PHONE = /^\+?[\d\s().-]{7,20}$/;

/** A tenant types how to reach them, so only a plain email address or phone number becomes a link. */
export function contactLink(contact: string): string | null {
  const text = contact.trim();
  if (EMAIL.test(text)) return `mailto:${text}`;
  return PHONE.test(text) ? phoneLink(text) : null;
}

export function phoneLink(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`;
}

const whole = (amount: string) => dollars(amount).replace(/\.00$/, '');

/** Such as "$1,600 to $2,000". */
export function rangeWords({ low, high }: PriceRange): string {
  return low === high ? t`about ${whole(low)}` : t`${whole(low)} to ${whole(high)}`;
}

export function verdictWords(verdict: Verdict, range: PriceRange): string {
  const usual = t`Most landlords around there paid ${rangeWords(range)}.`;
  return {
    low: t`That’s low. ${usual} Ask what it leaves out.`,
    fair: t`That’s fair. ${usual}`,
    high: t`That’s high. ${usual} Get another quote.`,
  }[verdict];
}
