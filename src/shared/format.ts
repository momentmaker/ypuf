import { CATEGORIES, type CategoryId } from './categories.ts';
import { daysBetween } from './dates.ts';
import { AMOUNT_PATTERN, dollars } from './money.ts';
import { isEnglish, pageLocale, plural, say, t } from './translate.ts';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const TYPED_AMOUNT = /^(-?)(\d{1,3}(?:,\d{3})+|\d*)(\.\d{1,2})?$/;

/** Reads what a person types, such as $1,284.50 or (35.00). Null when it is unclear. */
export function readAmount(typed: string): string | null {
  const text = typed
    .trim()
    .replace('−', '-')
    .replace(/^\((.+)\)$/, '-$1')
    .replace('$', '');
  const [, sign = '', whole = '', cents = ''] = TYPED_AMOUNT.exec(text) ?? [];
  if (!whole && !cents) return null;
  const amount = `${sign}${whole.replaceAll(',', '') || '0'}${cents}`;
  return AMOUNT_PATTERN.test(amount) ? amount : null;
}

function parts(date: string): { year: string; month: string; day: number } {
  const [year = '', month = '1', day = '1'] = date.slice(0, 10).split('-');
  return { year, month: MONTHS[Number(month) - 1] ?? '', day: Number(day) };
}

/** A day the way another language writes it. */
function dayElsewhere(date: string, hasYear: boolean): string {
  return new Date(`${date.slice(0, 10)}T00:00:00Z`).toLocaleDateString(pageLocale(), {
    ...(hasYear && { year: 'numeric' }),
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

/** The date in a time zone. In a browser, leave the zone out for the person's own date. */
export function localDate(at: Date, timeZone?: string): string {
  if (timeZone) return at.toLocaleDateString('sv-SE', { timeZone });
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}

/** The day something happened where the person is, from a time in UTC. */
export function dayOf(timestamp: string, timeZone?: string): string {
  return localDate(new Date(timestamp), timeZone);
}

export function dayName(date: string, today: string): string {
  const { year, month, day } = parts(date);
  const hasYear = year !== today.slice(0, 4);
  if (!isEnglish()) return dayElsewhere(date, hasYear);
  return `${month.slice(0, 3)} ${day}${hasYear ? `, ${year}` : ''}`;
}

/** The day it was added is certain. The day it was taken is what its camera thought. */
export function photoDays(
  { takenOn, createdAt }: { takenOn: string | null; createdAt: string },
  today: string,
): string {
  const added = dayOf(createdAt);
  if (takenOn === null || takenOn === added) return t`Added ${dayName(added, today)}`;
  return t`Taken ${dayName(takenOn, today)}, added ${dayName(added, today)}`;
}

export const monthName = (date: string): string => say(parts(date).month);

function monthElsewhere(date: string, options: Intl.DateTimeFormatOptions): string {
  const at = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  return at.toLocaleDateString(pageLocale(), { ...options, timeZone: 'UTC' });
}

/** Such as "Dec". */
export const shortMonth = (date: string): string => monthElsewhere(date, { month: 'short' });

/** Such as "December", or "December 2025" when that isn't this year. */
export const monthOfYear = (date: string, today: string): string =>
  monthElsewhere(date, {
    month: 'long',
    ...(date.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }),
  });

const FAR_OFF_DAYS = 330;

/** Without its year, somebody would take it for the same day this year. */
export const isFarOff = (date: string, today: string): boolean =>
  Math.abs(daysBetween(today, date)) > FAR_OFF_DAYS;

/** Leaves out the year unless the date is more than about a year away. */
export function longDay(date: string, today: string): string {
  const { year, month, day } = parts(date);
  const isFar = isFarOff(date, today);
  if (!isEnglish()) return dayElsewhere(date, isFar);
  return `${month} ${day}${isFar ? `, ${year}` : ''}`;
}

/** Such as "January 15 to 31", for days of one month. */
export function daysWords({ from, through }: { from: string; through: string }): string {
  const [first, last] = [longDay(from, from), longDay(through, from)];
  if (!isEnglish()) return t`${first} to ${last}`;
  return from === through ? first : `${first} to ${Number(through.slice(8))}`;
}

/** With its year, for a day that somebody could take for another one. */
export function wholeDay(date: string): string {
  const { year, month, day } = parts(date);
  return isEnglish() ? `${month} ${day}, ${year}` : dayElsewhere(date, true);
}

export const weekday = (date: string): string =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });

export function deadline(due: string, today: string): string {
  const days = daysBetween(today, due);
  if (days < 0) return t`${plural(-days, 'day')} late`;
  if (days === 0) return t`due today`;
  if (days === 1) return t`by tomorrow`;
  return t`by ${longDay(due, today)}`;
}

export function isLate(due: string | null, today: string): boolean {
  return due !== null && due < today;
}

/** For amounts that are only ever about right, such as a home's value. */
export const wholeAmount = (amount: string): string => dollars(amount).replace(/\.00$/, '');

export function fileSize(bytes: number): string {
  const units: [number, string][] = [
    [1024 ** 3, 'GB'],
    [1024 ** 2, 'MB'],
    [1024, 'KB'],
  ];
  const [size, unit] = units.find(([minimum]) => bytes >= minimum) ?? [1024, 'KB'];
  return `${Math.max(1, Math.round((bytes / size) * 10) / 10)} ${unit}`;
}

function joined(items: string[], word: 'and' | 'or'): string {
  const [last = '', ...before] = items.toReversed();
  if (before.length === 0) return last;
  if (!isEnglish()) return `${before.toReversed().join('、')}${say(word)}${last}`;
  const comma = items.length > 2 ? ',' : '';
  return `${before.toReversed().join(', ')}${comma} ${word} ${last}`;
}

const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

/** In words up to ten. */
export function count(value: number): string {
  return (isEnglish() && NUMBERS[value]) || String(value);
}

export const listOf = (items: string[]): string => joined(items, 'and');

export const anyOf = (items: string[]): string => joined(items, 'or');

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Where a cost goes on the form, under what it was for. Says which line that is when the owner named it. */
export function taxLineWords(category: CategoryId, isNamed: boolean): string {
  const { label, scheduleELine } = CATEGORIES[category];
  if (category === 'principal') return t`Not deducted`;
  if (category === 'improvement') return t`Improvement, depreciated over years`;
  return isNamed ? t`Line ${scheduleELine ?? ''}, ${label}` : t`Line ${scheduleELine ?? ''}`;
}

/** Such as "2 properties and 211 expenses". */
export function recordWords({ properties, expenses }: { properties: number; expenses: number }): string {
  return listOf([
    ...(properties > 0 ? [plural(properties, 'property', 'properties')] : []),
    ...(expenses > 0 ? [plural(expenses, 'expense')] : []),
  ]);
}

const DONE: Record<string, string> = {
  Add: 'Added',
  Back: 'Backed',
  Book: 'Booked',
  Cancel: 'Canceled',
  Change: 'Changed',
  Connect: 'Connected',
  Create: 'Created',
  Delete: 'Deleted',
  Discard: 'Discarded',
  Disconnect: 'Disconnected',
  Edit: 'Edited',
  Email: 'Emailed',
  Finish: 'Finished',
  File: 'Filed',
  Get: 'Got',
  Go: 'Went',
  Invite: 'Invited',
  Import: 'Imported',
  Join: 'Joined',
  Leave: 'Left',
  Mark: 'Marked',
  Match: 'Matched',
  Note: 'Noted',
  Pay: 'Paid',
  Post: 'Posted',
  Record: 'Recorded',
  Remove: 'Removed',
  Rename: 'Renamed',
  Renew: 'Renewed',
  Reopen: 'Reopened',
  Replace: 'Replaced',
  Schedule: 'Scheduled',
  Set: 'Set',
  Settle: 'Settled',
  Share: 'Shared',
  Start: 'Started',
  Stop: 'Stopped',
  Take: 'Took',
  Transfer: 'Transferred',
  Turn: 'Turned',
  Undo: 'Undid',
  Write: 'Wrote',
  Agree: 'Agreed',
  Keep: 'Kept',
  Make: 'Made',
  Put: 'Put',
  Remind: 'Reminded',
  Save: 'Saved',
  Send: 'Sent',
  Sign: 'Signed',
  Text: 'Texted',
  Tick: 'Ticked',
  Untick: 'Unticked',
};

/** Such as "2:14 PM", where the person is. */
export const timeOfDay = (moment: string): string =>
  new Date(moment).toLocaleTimeString(pageLocale(), { hour: 'numeric', minute: '2-digit' });

/** A change is described the way it is asked for ("Add bill"). In the log it has already happened. */
export function asDone(summary: string): string {
  if (!isEnglish()) return say(summary);
  const [verb = '', ...rest] = summary.split(' ');
  return [DONE[verb] ?? verb, ...rest].join(' ');
}
