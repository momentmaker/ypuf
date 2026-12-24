import { dayName } from '../shared/format.ts';
import { dollars } from '../shared/money.ts';
import type { PriceRange, Repair, Urgency, Verdict } from '../shared/repairs.ts';

export const URGENCY_WORDS: Record<Urgency, string> = {
  urgent: 'It can’t wait',
  normal: 'Soon',
  low: 'Whenever someone gets to it',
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
  if (doneOn !== null) return { words: `Fixed ${dayName(doneOn, today)}`, isLate: false };
  if (scheduledOn === null) {
    return { words: urgency === 'urgent' ? 'Nobody is coming yet' : 'Not scheduled yet', isLate: false };
  }
  const who = vendor ?? 'Someone';
  if (scheduledOn < today) return { words: `${who} was due ${dayName(scheduledOn, today)}`, isLate: true };
  if (scheduledOn === today) return { words: `${who} comes today`, isLate: false };
  return { words: `${who} comes ${dayName(scheduledOn, today)}`, isLate: false };
}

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
  return low === high ? `about ${whole(low)}` : `${whole(low)} to ${whole(high)}`;
}

export function verdictWords(verdict: Verdict, range: PriceRange): string {
  const usual = `Most landlords around there paid ${rangeWords(range)}.`;
  return {
    low: `That’s low. ${usual} Ask what it leaves out.`,
    fair: `That’s fair. ${usual}`,
    high: `That’s high. ${usual} Get another quote.`,
  }[verdict];
}
