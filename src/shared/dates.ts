import { isEnglish, pageLocale, t } from './translate.ts';

export const MS_PER_HOUR = 60 * 60 * 1000;
export const MS_PER_DAY = 24 * MS_PER_HOUR;

/** Dates are YYYY-MM-DD text everywhere, so that time zones can't shift them. */
export function daysAfter(date: string, days: number): string {
  return new Date(Date.parse(date) + days * MS_PER_DAY).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / MS_PER_DAY);
}

/** The same day in a later month, or that month's last day when it is shorter. */
export function monthsAfter(date: string, months: number, day = Number(date.slice(8, 10))): string {
  const [year = 0, month = 1] = date.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

/** Such as "1st" and "22nd". */
export function ordinal(day: number): string {
  if (!isEnglish()) return t`${day}th`;
  const isTeen = day % 100 >= 11 && day % 100 <= 13;
  return `${day}${(!isTeen && { 1: 'st', 2: 'nd', 3: 'rd' }[day % 10]) || 'th'}`;
}

/** Such as "February 1, 2027". */
export function longDate(date: string): string {
  return new Date(date).toLocaleDateString(pageLocale(), {
    timeZone: 'UTC',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export function monthName(month: number): string {
  return new Date(Date.UTC(2000, month, 1)).toLocaleDateString(pageLocale(), {
    timeZone: 'UTC',
    month: 'long',
  });
}
