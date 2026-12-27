import { daysAfter } from '../../shared/dates.ts';

/** Something found in what a person typed, and their words without it. */
export interface Piece<Value> {
  value: Value;
  rest: string;
}

export const tidy = (words: string): string =>
  words
    .replace(/\s+/g, ' ')
    .replace(/^[\s,;:.，。、；：]+/, '')
    .replace(/(\s*[,;:，。、；：]|\s+\.)+\s*$/, '')
    .trim();

export const without = (words: string, at: number, length: number): string =>
  tidy(`${words.slice(0, at).trimEnd()} ${words.slice(at + length).trimStart()}`);

/** Takes out the first match that means something. */
function take<Value>(
  words: string,
  pattern: RegExp,
  read: (match: RegExpExecArray) => Value | null,
): Piece<Value> | null {
  const match = pattern.exec(words);
  const value = match && read(match);
  return match && value !== null ? { value, rest: without(words, match.index, match[0].length) } : null;
}

const MONTHS = 'jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec'.split('|');
const MONTH =
  '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const WEEKDAYS = 'sun|mon|tue|wed|thu|fri|sat'.split('|');
const CHINESE_WEEKDAYS = '日一二三四五六';

/** Whether a day without its year is one that has been, or one to come. */
export type Lean = 'past' | 'next';

function realDay(year: number, month: number, day: number): string | null {
  const date = [year, String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
  const read = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(read.getTime()) && read.toISOString().slice(0, 10) === date ? date : null;
}

const nearest = (days: (string | null)[], today: string, lean: Lean): string | null => {
  const real = days.filter((day) => day !== null).toSorted();
  return (lean === 'past' ? real.findLast((day) => day <= today) : real.find((day) => day >= today)) ?? null;
};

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
const A_MEASURE = `(?!\\s*(?:inch|in\\b|"|”|hp\\b|ton))`;
const NOT_MORE_DIGITS = '(?!\\d|\\.\\d)';

type DayRule = [RegExp, (match: RegExpExecArray, today: string, lean: Lean) => string | null];

const DAY_RULES: DayRule[] = [
  ...DAYS_AWAY.map(([pattern, away]): DayRule => [pattern, (_, today) => daysAfter(today, away)]),
  [
    /(?:\bon\s+)?\b(\d{4})-(\d{2})-(\d{2})\b/i,
    ([, year, month, day]) => realDay(Number(year), Number(month), Number(day)),
  ],
  [
    new RegExp(
      `(?:\\bon\\s+)?\\b${MONTH}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?${NOT_MORE_DIGITS}(?:,\\s*(20\\d{2}))?\\b`,
      'i',
    ),
    ([, name = '', day, year], today, lean) => {
      const month = MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;
      return year ? realDay(Number(year), month, Number(day)) : onThisDay(month, Number(day), today, lean);
    },
  ],
  [
    new RegExp(
      `(?:\\bon\\s+)?(?<![\\w./-])(\\d{1,2})/(\\d{1,2})(?:/(20\\d{2}|\\d{2}))?(?![\\w/])${A_MEASURE}`,
      'i',
    ),
    ([, month, day, year], today, lean) =>
      year
        ? realDay(Number(year.padStart(4, '20')), Number(month), Number(day))
        : onThisDay(Number(month), Number(day), today, lean),
  ],
  [
    /(?:(\d{4})年)?(\d{1,2})月(\d{1,2})[日号]?/,
    ([, year, month, day], today, lean) =>
      year
        ? realDay(Number(year), Number(month), Number(day))
        : onThisDay(Number(month), Number(day), today, lean),
  ],
  [
    /(?:\bon\s+)?\bthe\s+(\d{1,2})(?:st|nd|rd|th)\b/i,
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

export function dayIn(words: string, today: string, lean: Lean): Piece<string | null> {
  for (const [pattern, read] of DAY_RULES) {
    const found = take(words, pattern, (match) => read(match, today, lean));
    if (found) return found;
  }
  return { value: null, rest: words };
}

const AMOUNT =
  /(?<![\w./-])(\$\s?)?(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?(?![\w/%-]|\.\d|,\d)(\s*(?:dollars|bucks|usd)\b|\s*(?:美元|元|块钱?|刀))?/gi;
/** "24 miles" and "3 months" are not money. */
const A_COUNT =
  /^\s*(?:miles?|mi|km|am|pm|o.?clock|hours?|hrs?|days?|weeks?|months?|years?|percent|feet|ft|sq|gallons?|gal|inch(?:es)?|lbs?)\b|^\s*(?:英里|公里|点|小时|天|周|个|年|月)/i;
const AFTER_PAID = /(?:\b(?:paid|pays?|sent|gave|spent|for)|[付交花]了?)\s*$/i;

export interface Priced extends Piece<string | null> {
  /** What stood on each side. "Amazon 23.10 light bulbs" says where, and then what. */
  before: string;
  after: string;
}

/** "January 2027" is a month, and 5125550110 is a phone number. */
const AFTER_MONTH = new RegExp(`\\b${MONTH}\\.?\\s+$`, 'i');
const isYear = (whole: string, before: string): boolean =>
  /^20[23]\d$/.test(whole) && AFTER_MONTH.test(before);
const SHORTEST_PHONE = 7;
/** "3 keys" and "4 smoke alarms" are how many. */
const MOST_THINGS = 99;
const THINGS_NEXT =
  /^\s+(?!(?:for|at|to|from|on|by|and|in|paid|check|rent|due)\b)(?:[a-z]+\s+){0,2}[a-z]{2,}s\b(?!['’])/i;

/** "3 keys, 12.50" has two numbers. The one with a dollar sign or with cents is the price. */
export function amountIn(words: string): Priced {
  const [price] = [...words.matchAll(AMOUNT)]
    .map((match) => {
      const [all, sign, whole = '', cents = '', unit] = match;
      const before = words.slice(0, match.index);
      const after = words.slice(match.index + all.length);
      const isMarked = Boolean(sign || unit);
      const isPlain = !isMarked && cents === '' && !whole.includes(',');
      const isSomethingElse =
        (!isMarked && A_COUNT.test(after)) ||
        (isPlain && (whole.length >= SHORTEST_PHONE || isYear(whole, before)));
      const isHowMany = isPlain && Number(whole) <= MOST_THINGS && THINGS_NEXT.test(after);
      return {
        at: match.index,
        length: all.length,
        amount: isSomethingElse
          ? '0'
          : `${whole.replaceAll(',', '')}${cents === '' ? '' : cents.padEnd(3, '0')}`,
        weight:
          8 * Number(isMarked) +
          4 * Number(cents !== '') +
          2 * Number(!isHowMany) +
          Number(AFTER_PAID.test(before)),
      };
    })
    .filter(({ amount }) => Number(amount) > 0)
    .toSorted((a, b) => b.weight - a.weight);
  if (!price) return { value: null, rest: words, before: words, after: '' };
  return {
    value: price.amount,
    rest: without(words, price.at, price.length),
    before: tidy(words.slice(0, price.at)),
    after: tidy(words.slice(price.at + price.length)),
  };
}

const WAYS: Record<string, string> = {
  zelle: 'Zelle',
  venmo: 'Venmo',
  cashapp: 'Cash App',
  paypal: 'PayPal',
};
const wayOf = (typed = ''): string | null =>
  WAYS[typed.toLowerCase().replace(' ', '')] ?? (typed.toLowerCase() || null);

const CHECK = /,?\s*(?:\b(by|with|via)\s+)?\bchecks?\s*(#|no\.?\s*#?|number\s*)?\s*(\d{1,8})\b\s*,?/i;
const OTHER_WAY =
  /,?\s*(?:\b(?:by|with|via|through|in|on)\s+)?\b(zelle|venmo|cash ?app|paypal|cash|money order|direct deposit)\b|,?\s*\b(?:by|with|via)\s+(check)\b/i;

/**
 * Such as "Zelle" or "check 1042", the way it goes next to a payment. In "HVAC check 89" and "paid by check 1200" there
 * is no other number, so that one is the price.
 */
export function paidWithIn(words: string): Piece<string | null> {
  const [all = '', by, mark, number] = CHECK.exec(words) ?? [];
  if (number !== undefined) {
    const at = words.indexOf(all);
    const rest = without(words, at, all.length);
    const hasPrice = amountIn(by || at === 0 ? rest : words.slice(0, at)).value !== null;
    if (mark || hasPrice) return { value: `check ${number}`, rest };
  }
  const found = take(words, OTHER_WAY, ([, way, check]) => wayOf(way ?? check));
  return found ?? { value: null, rest: words };
}
