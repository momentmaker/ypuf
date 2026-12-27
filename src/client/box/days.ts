import { daysAfter, daysBetween } from '../../shared/dates.ts';
import { MARK, type Piece, take } from './piece.ts';
import { amountIn } from './prices.ts';

const MONTHS = 'jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec'.split('|');
const MONTH =
  '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const WEEKDAYS = 'sun|mon|tue|wed|thu|fri|sat'.split('|');
const CHINESE_WEEKDAYS = '日一二三四五六';

/** Whether a day without its year has been, is still to come, or is when a bill is due, which can be a little late. */
export type Lean = 'past' | 'next' | 'due';

function realDay(year: number, month: number, day: number): string | null {
  const date = [year, String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
  const read = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(read.getTime()) && read.toISOString().slice(0, 10) === date ? date : null;
}

const MOST_DAYS_LATE = 60;
const A_LONG_WAIT = 180;
const SOON = 45;
const LONG_AGO = 180;

function nearest(days: (string | null)[], today: string, lean: Lean): string | null {
  const real = days.filter((day) => day !== null).toSorted();
  const last = real.findLast((day) => day <= today) ?? null;
  const next = real.find((day) => day >= today) ?? null;
  if (lean === 'past') {
    // On December 26, January 5 is the coming one, and nobody means the one from almost a year ago.
    const isComing =
      next !== null &&
      daysBetween(today, next) <= SOON &&
      (last === null || daysBetween(last, today) > LONG_AGO);
    return isComing ? next : last;
  }
  const isJustGoneBy =
    lean === 'due' &&
    last !== null &&
    daysBetween(last, today) <= MOST_DAYS_LATE &&
    (next === null || daysBetween(today, next) > A_LONG_WAIT);
  return isJustGoneBy ? last : next;
}

function onThisDay(month: number, day: number, today: string, lean: Lean): string | null {
  const year = Number(today.slice(0, 4));
  return nearest(
    [-1, 0, 1].map((more) => realDay(year + more, month, day)),
    today,
    lean,
  );
}

function onThisDayOfTheMonth(day: number, today: string, lean: Lean): string | null {
  const [year = 0, month = 1] = today.split('-').map(Number);
  const months = [-2, -1, 0, 1, 2].map((more) => new Date(Date.UTC(year, month - 1 + more, 1)));
  return nearest(
    months.map((first) => realDay(first.getUTCFullYear(), first.getUTCMonth() + 1, day)),
    today,
    lean,
  );
}

const weekdayOf = (day: string): number => new Date(`${day}T00:00:00Z`).getUTCDay();

/** The bare name of today is today. "Last" and "next" say themselves which way to look. */
function onWeekday(weekday: number, today: string, lean: Lean, said = ''): string {
  const away = (weekday - weekdayOf(today) + 7) % 7;
  if (said.toLowerCase() === 'last') return daysAfter(today, away - 7);
  if (said.toLowerCase() === 'next') return daysAfter(today, away || 7);
  return daysAfter(today, lean === 'past' && away > 0 ? away - 7 : away);
}

const MONDAY = 1;

/** In Chinese, "next Friday" is the one in the next week, and a week starts on Monday. */
function inWeek(weekday: number, today: string, weeks: number): string {
  const sinceMonday = (day: number) => (day - MONDAY + 7) % 7;
  return daysAfter(today, sinceMonday(weekday) - sinceMonday(weekdayOf(today)) + 7 * weeks);
}

const DAYS_AWAY: [RegExp, number][] = [
  [/\btoday\b|今天/i, 0],
  [/\bthe day before yesterday\b|前天/i, -2],
  [/\byesterday\b|昨天/i, -1],
  [/\btomorrow\b|明天/i, 1],
  [/后天/, 2],
];
const NUMBERS = 'a|one|two|three|four|five|six|seven|eight|nine|ten'.split('|');
const CHINESE_NUMBERS = '一二三四五六七八九十';
const numberFrom = (said: string): number => {
  const word = said.toLowerCase();
  if (/^\d+$/.test(word)) return Number(word);
  if (word === '两' || word === 'a couple of') return 2;
  return Math.max(NUMBERS.indexOf(word), CHINESE_NUMBERS.indexOf(word) + 1, 1);
};
/** "3/4 plywood" and "1/2 gallon" are sizes. "12/20 lumber" is a day. */
const A_SIZE =
  /^\s*(?:"|”|(?:inch(?:es)?|in|hp|tons?|gallons?|gal|cups?|pounds?|lbs?|hours?|day|off|price|month|bath|plywood|drywall|sheetrock|lumber|boards?|osb|pipes?|pvc|pex|copper|conduit|valves?|elbows?|fittings?|bolts?|screws?|nails?|bits?|hose|tubing|trim)\b)/i;
const isSize = (month: string, day: string, next: string): boolean =>
  [2, 3, 4, 8, 16, 32].includes(Number(day)) && Number(month) < Number(day) && A_SIZE.test(next);
const NOT_MORE_DIGITS = '(?!\\d|\\.\\d)';
const MONTH_AND_DAY = `(?:\\bon\\s+)?\\b${MONTH}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?${NOT_MORE_DIGITS}`;
const monthFrom = (name = ''): number => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;
/** Further away than this, "Dec 1 2050" may as well be an amount. */
const MOST_YEARS_AWAY = 2;

/** The last day of a month, whichever year is meant. */
const atTheEndOf = (month: number, today: string, lean: Lean): string | null => {
  const year = Number(today.slice(0, 4));
  return nearest(
    [-1, 0, 1].map((more) => lastDayOf(year + more, month)),
    today,
    lean,
  );
};

const lastDayOf = (year: number, month: number): string =>
  new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);

/** The last day of this month, or of one before or after it. */
const atTheEndIn = (months: number, today: string): string =>
  lastDayOf(Number(today.slice(0, 4)), Number(today.slice(5, 7)) + months);

type DayRule = [RegExp, (match: RegExpExecArray, today: string, lean: Lean, rest: string) => string | null];

const DAY_RULES: DayRule[] = [
  ...DAYS_AWAY.map(([pattern, away]): DayRule => [pattern, (_, today) => daysAfter(today, away)]),
  [
    new RegExp(
      `(?:\\babout\\s+)?\\b(\\d{1,3}|a couple of|${NUMBERS.join('|')})\\s+(day|week)s?\\s+ago\\b`,
      'i',
    ),
    ([, many = '', unit], today) =>
      daysAfter(today, -numberFrom(many) * (unit?.toLowerCase() === 'week' ? 7 : 1)),
  ],
  [
    new RegExp(`(\\d{1,3}|[${CHINESE_NUMBERS}两])(天|周|个?星期)(?:以)?前`),
    ([, many = '', unit], today) => daysAfter(today, -numberFrom(many) * (unit === '天' ? 1 : 7)),
  ],
  [
    new RegExp(
      `(?:\\b(?:at|by|until)\\s+)?(?:\\bthe\\s+)?\\bend\\s+of\\s+(?:${MONTH}\\b|(?:the|this)\\s+month\\b)`,
      'i',
    ),
    ([, name], today, lean) => (name ? atTheEndOf(monthFrom(name), today, lean) : atTheEndIn(0, today)),
  ],
  [/(\d{1,2})月底/, ([, month], today, lean) => atTheEndOf(Number(month), today, lean)],
  [
    /(?:([上下])个?|本|这个)?月底/,
    ([, which], today) => atTheEndIn(which === '上' ? -1 : which === '下' ? 1 : 0, today),
  ],
  [
    /(?:\bon\s+)?\b(\d{4})-(\d{2})-(\d{2})\b/i,
    ([, year, month, day]) => realDay(Number(year), Number(month), Number(day)),
  ],
  [
    new RegExp(`${MONTH_AND_DAY}(,)?\\s*(20\\d{2})\\b`, 'i'),
    ([, name, day, comma, year], today, _, rest) => {
      const isNear = Math.abs(Number(year) - Number(today.slice(0, 4))) <= MOST_YEARS_AWAY;
      const isYear = comma !== undefined || isNear || amountIn(rest).value !== null;
      return isYear ? realDay(Number(year), monthFrom(name), Number(day)) : null;
    },
  ],
  [
    new RegExp(MONTH_AND_DAY, 'i'),
    ([, name, day], today, lean) => onThisDay(monthFrom(name), Number(day), today, lean),
  ],
  [
    /(?:\bon\s+)?(?<![\w./-])(\d{1,2})\/(\d{1,2})(?:\/(20\d{2}|\d{2}))?(?![\w/])/i,
    ({ 0: all, 1: month = '', 2: day = '', 3: year, index, input }, today, lean) => {
      if (year) return realDay(Number(year.padStart(4, '20')), Number(month), Number(day));
      if (isSize(month, day, input.slice(index + all.length))) return null;
      return onThisDay(Number(month), Number(day), today, lean);
    },
  ],
  [
    /(?:(\d{4})年)?(\d{1,2})月(\d{1,2})[日号]?/,
    ([, year, month, day], today, lean) =>
      year
        ? realDay(Number(year), Number(month), Number(day))
        : onThisDay(Number(month), Number(day), today, lean),
  ],
  [
    /(?:\bon\s+)?\bthe\s+(\d{1,2})(?:st|nd|rd|th)\b(?!\s+(?:floor|bed|bedroom|bath|bathroom|story|storey|level|unit|house|home(?!\s+depot)|property|rental|door|window|room|one|half|notice|payment|tenant|key|set|coat|time|street|st|avenue|ave)\b)/i,
    ([, day], today, lean) => onThisDayOfTheMonth(Number(day), today, lean),
  ],
  [/(\d{1,2})[日号]/, ([, day], today, lean) => onThisDayOfTheMonth(Number(day), today, lean)],
  [
    /(?:\b(?:on|this)\s+)*(?:\b(last|next)\s+)?\b(?:(sun|mon|tues|wednes|thurs|fri|satur)day|(mon|tues?|wed|thu(?:rs?)?|fri))\b/i,
    ([, said, long, short], today, lean) =>
      onWeekday(WEEKDAYS.indexOf((long ?? short ?? '').slice(0, 3).toLowerCase()), today, lean, said),
  ],
  [
    /([上下])?这?(?:周|星期|礼拜)([一二三四五六日天])/,
    ([, week, name = ''], today, lean) => {
      const weekday = CHINESE_WEEKDAYS.indexOf(name === '天' ? '日' : name);
      if (week) return inWeek(weekday, today, week === '上' ? -1 : 1);
      return onWeekday(weekday, today, lean);
    },
  ],
];

export function dayIn(
  words: string,
  today: string,
  lean: Lean,
  mark: typeof MARK.day | typeof MARK.laterDay = MARK.day,
): Piece<string | null> {
  for (const [pattern, read] of DAY_RULES) {
    const found = take(words, pattern, mark, (match, rest) => read(match, today, lean, rest));
    if (found) return found;
  }
  return { value: null, rest: words };
}

/** "Last month's rent" is about which rent, and not about when. */
const SOME_TIME = new RegExp(
  `\\b(?:last (?:week|month|weekend)|the other (?:day|week)|recently|a while (?:ago|back)|(?:a few|some|several) (?:days|weeks) ago|last year|(?:about )?(?:\\d{1,2}|an?|one|two|three|four|five|six|a couple of|a few|several) (?:months?|years?) ago|(?:back )?in (?:${MONTH}|20[2-4]\\d))\\b(?!['’]s|\\s+\\d)|上(?:周|个?月|星期)(?![一二三四五六日天])|前几天|最近`,
  'i',
);

/** A time that nobody could put a day on. */
export function someTimeIn(words: string): Piece<boolean> {
  return take(words, SOME_TIME, MARK.someTime, () => true) ?? { value: false, rest: words };
}
