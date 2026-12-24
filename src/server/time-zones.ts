import { daysAfter } from '../shared/dates.ts';
import { localDate } from '../shared/format.ts';

const MONDAY = 1;
const REPORT_HOUR = 7;

export function isTimeZone(name: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

/** How far a zone's clocks are from UTC at one moment, in milliseconds. */
function offsetAt(moment: number, timeZone: string): number {
  const clock = new Date(moment).toLocaleString('sv-SE', { timeZone });
  return Date.parse(`${clock.replace(' ', 'T')}Z`) - Math.floor(moment / 1000) * 1000;
}

/** The moment when clocks in a zone show this date and hour. */
export function momentOf(date: string, hour: number, timeZone: string): Date {
  const asUtc = Date.parse(date) + hour * 60 * 60 * 1000;
  const guess = asUtc - offsetAt(asUtc, timeZone);
  return new Date(asUtc - offsetAt(guess, timeZone));
}

/** The next time it is Monday, 7 in the morning, in a zone. */
export function nextMonday(after: Date, timeZone: string): Date {
  const today = localDate(after, timeZone);
  const days = (MONDAY - new Date(today).getUTCDay() + 7) % 7;
  const monday = momentOf(daysAfter(today, days), REPORT_HOUR, timeZone);
  return monday > after ? monday : momentOf(daysAfter(today, days + 7), REPORT_HOUR, timeZone);
}
