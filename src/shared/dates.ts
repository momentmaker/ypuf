export const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Dates are YYYY-MM-DD text everywhere, so that time zones can't shift them. */
export function daysAfter(date: string, days: number): string {
  return new Date(Date.parse(date) + days * MS_PER_DAY).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / MS_PER_DAY);
}

/** Such as "1st" and "22nd". */
export function ordinal(day: number): string {
  const isTeen = day % 100 >= 11 && day % 100 <= 13;
  return `${day}${(!isTeen && { 1: 'st', 2: 'nd', 3: 'rd' }[day % 10]) || 'th'}`;
}

/** Such as "February 1, 2027". */
export function longDate(date: string): string {
  return new Date(date).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export function monthName(month: number): string {
  return new Date(Date.UTC(2000, month, 1)).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long' });
}
