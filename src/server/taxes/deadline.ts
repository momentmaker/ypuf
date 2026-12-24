import { daysAfter } from '../../shared/dates.ts';
import type { Season } from '../../shared/taxes.ts';

const DAYS_AFTER_NOTICE = 30;
const MONDAY = 1;

const weekday = (date: string): number => new Date(date).getUTCDay();

/** The first Monday on or after a date. */
function mondayFrom(date: string): string {
  return daysAfter(date, (MONDAY - weekday(date) + 7) % 7);
}

/** The holidays that can fall on a protest deadline. */
function holidays(year: number): string[] {
  const memorialDay = mondayFrom(`${year}-05-25`);
  const laborDay = mondayFrom(`${year}-09-01`);
  return [memorialDay, `${year}-06-19`, `${year}-07-04`, laborDay];
}

function nextBusinessDay(date: string): string {
  const isWeekend = weekday(date) % 6 === 0;
  const isHoliday = holidays(Number(date.slice(0, 4))).includes(date);
  return isWeekend || isHoliday ? nextBusinessDay(daysAfter(date, 1)) : date;
}

/** Texas Tax Code sections 41.44(a) and 1.06: May 15, or 30 days after the notice was mailed when that is later. */
export function protestDeadline(taxYear: number, noticeDate: string | null = null): string {
  const general = `${taxYear}-05-15`;
  const afterNotice = noticeDate === null ? general : daysAfter(noticeDate, DAYS_AFTER_NOTICE);
  return nextBusinessDay(afterNotice > general ? afterNotice : general);
}

export function seasonOf(taxYear: number, today: string, noticeDate: string | null = null): Season {
  const deadline = protestDeadline(taxYear, noticeDate);
  return { taxYear, deadline, isOpen: today <= deadline };
}

/** The first May deadline that hasn't passed. */
export function nextSeason(today: string): Season {
  const thisYear = seasonOf(Number(today.slice(0, 4)), today);
  return thisYear.isOpen ? thisYear : seasonOf(thisYear.taxYear + 1, today);
}
