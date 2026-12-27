import { AMOUNT_PATTERN } from '../../shared/money.ts';
import { type Piece, take, tidy, without } from './piece.ts';

const AMOUNT =
  /(?<![\w./-]|\d,)(\$\s?)?(?:(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?|(\.\d{2}))(?![\w/%-]|\.\d|,\d)(\s*(?:dollars|bucks|usd)\b|\s*(?:美元|元|块钱?|刀))?/gi;
/** "24 miles" and "3 months" are not money. */
const A_COUNT =
  /^\s*(?:miles?|mi|km|am|pm|o.?clock|hours?|hrs?|days?|weeks?|months?|years?|percent|feet|ft|sq|gallons?|gal|inch(?:es)?|lbs?)\b|^\s*(?:英里|公里|点|小时|天|周|个|年|月)/i;
const AFTER_PAID = /(?:\b(?:paid|pays?|sent|gave|spent|for)|[付交花]了?)\s*$/i;
/** "January 2027", "in 2026", and "property tax 2026" are about a year. */
const A_YEAR = /^20[0-4]\d$/;
const BEFORE_YEAR =
  /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+$|\b(?:in|for|since|during|year|of|tax|taxes)\s+$/i;
/** 5125550110 is a phone number. */
const SHORTEST_PHONE = 7;
/** "3 keys" and "4 smoke alarms" are how many. */
const MOST_THINGS = 99;
const THINGS_NEXT =
  /^\s+(?!(?:for|at|to|from|on|by|and|in|paid|check|rent|due)\b)(?:[a-z]+\s+){0,2}[a-z]{2,}s\b(?!['’])/i;

const ONE_THING_NEXT = /^\s+(?!(?:for|at|to|from|on|by|and|in|paid|check|rent|due)\b)[a-z]{2,}/i;

export interface Priced extends Piece<string | null> {
  /** What stood on each side. "Amazon 23.10 light bulbs" says where, and then what. */
  before: string;
  after: string;
  /** False when the only number could also be how many, or a year. */
  isClear: boolean;
}

interface Price {
  at: number;
  length: number;
  amount: string;
  isClear: boolean;
  weight: number;
}

function priceOf(match: RegExpExecArray, words: string): Price | null {
  const [all, sign, whole = '', cents = '', onlyCents, unit] = match;
  const before = words.slice(0, match.index);
  const after = words.slice(match.index + all.length);
  const isMarked = Boolean(sign || unit);
  const hasCents = cents !== '' || onlyCents !== undefined;
  const isPlain = !isMarked && !hasCents && !whole.includes(',');
  if (!isMarked && A_COUNT.test(after)) return null;
  if (isPlain && whole.length >= SHORTEST_PHONE) return null;
  if (isPlain && A_YEAR.test(whole) && BEFORE_YEAR.test(before)) return null;
  const amount = onlyCents
    ? `0${onlyCents}`
    : `${whole.replaceAll(',', '')}${cents === '' ? '' : cents.padEnd(3, '0')}`;
  if (!AMOUNT_PATTERN.test(amount) || Number(amount) === 0) return null;
  const isHowMany =
    (Number(whole) <= MOST_THINGS && THINGS_NEXT.test(after)) ||
    (whole === '1' && ONE_THING_NEXT.test(after));
  const isClear = !(isPlain && (isHowMany || A_YEAR.test(whole)));
  return {
    at: match.index,
    length: all.length,
    amount,
    isClear,
    weight:
      8 * Number(isMarked) + 4 * Number(hasCents) + 2 * Number(isClear) + Number(AFTER_PAID.test(before)),
  };
}

/** "3 keys, 12.50" has two numbers. The one with a dollar sign or with cents is the price. */
export function amountIn(words: string): Priced {
  const [price] = [...words.matchAll(AMOUNT)]
    .flatMap((match) => priceOf(match, words) ?? [])
    .toSorted((a, b) => b.weight - a.weight);
  if (!price) return { value: null, rest: words, before: words, after: '', isClear: false };
  return {
    value: price.amount,
    rest: without(words, price.at, price.length),
    before: tidy(words.slice(0, price.at)),
    after: tidy(words.slice(price.at + price.length)),
    isClear: price.isClear,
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

const CHECK = /,?\s*(?:\b(by|with|via)\s+)?\bchecks?\s*(#|no\.?\s*#?|number\s*)?\s*(\d{1,8})\b(?!\.\d)\s*,?/i;
const OTHER_WAY =
  /,?\s*(?:\b(?:by|with|via|through|in|on)\s+)?\b(zelle|venmo|cash ?app|paypal|cash|money order|direct deposit)\b|,?\s*\b(?:by|with|via)\s+(check)\b/i;
/** Checks start at 101. */
const SHORTEST_CHECK = 3;

/**
 * Such as "Zelle" or "check 1042", the way it goes next to a payment. In "HVAC check 89" and "paid by check 1200" there
 * is no other price, so that one is it.
 */
export function paidWithIn(words: string): Piece<string | null> {
  const check = CHECK.exec(words);
  const [all = '', by, mark, number = ''] = check ?? [];
  if (check) {
    const rest = without(words, check.index, all.length);
    const isNumbered = by !== undefined || number.length >= SHORTEST_CHECK;
    if (mark || (isNumbered && amountIn(rest).isClear)) return { value: `check ${number}`, rest };
  }
  const found = take(words, OTHER_WAY, ([, way, byCheck]) => wayOf(way ?? byCheck));
  return found ?? { value: null, rest: words };
}
