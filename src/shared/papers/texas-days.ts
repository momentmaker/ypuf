import { daysAfter } from '../dates.ts';

/** Month and day of the holidays that don't move, from Government Code 662.003. */
const FIXED = [
  '01-01',
  '01-19',
  '03-02',
  '04-21',
  '06-19',
  '07-04',
  '08-27',
  '11-11',
  '12-24',
  '12-25',
  '12-26',
];
/** On a weekend, federal offices close on the Friday before or the Monday after instead. */
const FEDERAL_FIXED = ['01-01', '06-19', '07-04', '11-11', '12-25'];

const SUNDAY = 0;
const MONDAY = 1;
const THURSDAY = 4;
const SATURDAY = 6;

const weekdayOf = (date: string): number => new Date(`${date}T00:00:00Z`).getUTCDay();

/** Which one of its kind in the month it is, such as the third Monday. */
const isNth = (date: string, month: string, weekday: number, nth: number): boolean =>
  date.slice(5, 7) === month && weekdayOf(date) === weekday && Math.ceil(Number(date.slice(8)) / 7) === nth;

const isThanksgiving = (date: string): boolean => isNth(date, '11', THURSDAY, 4);

/** State and federal holidays in Texas. */
export function isTexasHoliday(date: string): boolean {
  const [yesterday, tomorrow] = [daysAfter(date, -1), daysAfter(date, 1)];
  return (
    FIXED.includes(date.slice(5)) ||
    (weekdayOf(yesterday) === SUNDAY && FEDERAL_FIXED.includes(yesterday.slice(5))) ||
    (weekdayOf(tomorrow) === SATURDAY && FEDERAL_FIXED.includes(tomorrow.slice(5))) ||
    isNth(date, '01', MONDAY, 3) ||
    isNth(date, '02', MONDAY, 3) ||
    (weekdayOf(date) === MONDAY && date.slice(5, 7) === '05' && daysAfter(date, 7).slice(5, 7) === '06') ||
    isNth(date, '09', MONDAY, 1) ||
    isNth(date, '10', MONDAY, 2) ||
    isThanksgiving(date) ||
    isThanksgiving(yesterday)
  );
}

/**
 * The last day of a notice, the way Property Code 24.0042 counts: not the day they get it, but weekends and holidays, and
 * on to the next working day when it would end on one of those.
 */
export function lastDayOfNotice(receivedOn: string, days: number): string {
  let last = daysAfter(receivedOn, days);
  while ([SATURDAY, SUNDAY].includes(weekdayOf(last)) || isTexasHoliday(last)) last = daysAfter(last, 1);
  return last;
}
