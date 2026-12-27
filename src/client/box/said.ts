import { daysAfter } from '../../shared/dates.ts';

/** Something found in what a person typed, and their words without it. */
export interface Piece<Value> {
  value: Value;
  rest: string;
}

const tidy = (words: string): string =>
  words
    .replace(/\s+/g, ' ')
    .replace(/^[\s,;:.，。、；：]+/, '')
    .replace(/(\s*[,;:，。、；：]|\s+\.)+\s*$/, '')
    .trim();

const without = (words: string, at: number, length: number): string =>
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

function onWeekday(weekday: number, today: string, lean: Lean): string {
  const away = (weekday - new Date(`${today}T00:00:00Z`).getUTCDay() + 7) % 7;
  return daysAfter(today, lean === 'past' ? away - 7 : away || 7);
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
    /(?:\b(?:on|last|this|next)\s+)*\b(?:(sun|mon|tues|wednes|thurs|fri|satur)day|(mon|tues?|wed|thu(?:rs?)?|fri))\b/i,
    ([, long, short], today, lean) =>
      onWeekday(WEEKDAYS.indexOf((long ?? short ?? '').slice(0, 3).toLowerCase()), today, lean),
  ],
  [
    /[上下这]?(?:周|星期|礼拜)([一二三四五六日天])/,
    ([, name = ''], today, lean) =>
      onWeekday(CHINESE_WEEKDAYS.indexOf(name === '天' ? '日' : name), today, lean),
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

/** "3 keys, 12.50" has two numbers. The one with a dollar sign or with cents is the price. */
export function amountIn(words: string): Priced {
  const [price] = [...words.matchAll(AMOUNT)]
    .filter((match) => match[4] || !A_COUNT.test(words.slice(match.index + match[0].length)))
    .map((match) => {
      const [all, sign, whole = '', cents = '', unit] = match;
      const isAfterPaid = AFTER_PAID.test(words.slice(0, match.index));
      const weight = sign || unit ? 3 : cents ? 2 : isAfterPaid ? 1 : 0;
      const amount = `${whole.replaceAll(',', '')}${cents === '' ? '' : cents.padEnd(3, '0')}`;
      return { at: match.index, length: all.length, amount, weight };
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

const PAID_WITH =
  /,?\s*(?:\b(?:by|with|via|through|in|on)\s+)?\b(?:(checks?)\s+(?:(?:no\.?|number)\s*)?#?(\d{1,8})|(zelle|venmo|cash ?app|paypal|cash|money order|direct deposit))\b/i;

/** Such as "Zelle" or "check 1042", the way it goes next to a payment. */
export function paidWithIn(words: string): Piece<string | null> {
  const found = take(words, PAID_WITH, ([, check, number, way]) => (check ? `check ${number}` : wayOf(way)));
  return found ?? { value: null, rest: words };
}

export interface Place {
  propertyId: string;
  clusterId: string;
  /** What the owner calls it. */
  name: string;
  street: string;
  units: { id: string; name: string }[];
}

export interface Spot {
  place: Place;
  /** Null for the whole place, or when nobody said. */
  unitId: string | null;
}

interface Token {
  /** In small letters, without accents. */
  word: string;
  at: number;
  end: number;
}

const HAN = /\p{Script=Han}/u;
/** Keeps the length, so that a place in one is the same place in the other. */
const plain = (words: string): string =>
  words.replace(/\p{L}/gu, (letter) => letter.normalize('NFD').charAt(0).toLowerCase());

const tokensOf = (words: string): Token[] =>
  [...plain(words).matchAll(/[\p{Script=Latin}\p{N}]+/gu)].map(({ 0: word, index }) => ({
    word,
    at: index,
    end: index + word.length,
  }));

/** Words that many addresses share, so one of them alone names no rental. Long forms and short ones are the same. */
const SHARED_WORDS: Record<string, string> = Object.fromEntries(
  `street st|avenue ave|road rd|lane ln|drive dr|court ct|circle cir|boulevard blvd|place pl|trail trl|cove cv
   parkway pkwy|highway hwy|loop lp|terrace ter|way|north n|south s|east e|west w|house|home|townhouse|condo|duplex
   triplex|fourplex|apartment apartments apt|unit|building|rental|the|a|of|on|at|in|my|our|and`
    .split(/[|\n]/)
    .flatMap((same) => {
      const [first = '', ...others] = same.trim().split(' ');
      return [first, ...others].map((word) => [word, first]);
    }),
);
const sameWord = (word: string): string => SHARED_WORDS[word] ?? word;
const isTelling = (word: string): boolean => !Object.hasOwn(SHARED_WORDS, word) && !/^\d+$/.test(word);

interface Run {
  at: number;
  end: number;
  weight: number;
}

/** With the number of the house, when that's there as well. */
const byWeight = (a: Run, b: Run): number => b.weight - a.weight || b.end - b.at - (a.end - a.at);

/** The words that name a place, as far as they stand together. */
function runOf(name: string, words: string, tokens: Token[]): Run | null {
  if (HAN.test(name)) {
    const at = plain(words).indexOf(plain(name));
    return at < 0 ? null : { at, end: at + name.length, weight: name.length };
  }
  const own = tokensOf(name).map(({ word }) => sameWord(word));
  const runs: Token[][] = [];
  for (const token of tokens) {
    const last = runs.at(-1);
    const before = last?.at(-1);
    const isNext = before !== undefined && /^[\s,.]*$/.test(words.slice(before.end, token.at));
    if (!own.includes(sameWord(token.word))) runs.push([]);
    else if (isNext) last?.push(token);
    else runs.push([token]);
  }
  const [best] = runs
    .map((run) => {
      const telling = new Set(run.map(({ word }) => word).filter(isTelling)).size;
      const isWhole = run.length === own.length && own.length > 1;
      return { at: run[0]?.at ?? 0, end: run.at(-1)?.end ?? 0, weight: telling + (isWhole ? 0.5 : 0) };
    })
    .filter(({ weight }) => weight > 0)
    .toSorted(byWeight);
  return best ?? null;
}

const BEFORE_PLACE = /(?:\b(?:at|in|for|on|from)\s+)?(?:\bthe\s+)?(?:在)?$/i;
const UNIT =
  /(?:\b(?:unit|apt\.?|apartment|suite|ste\.?)\s*#?|#)\s*([a-z0-9]+)(?![a-z0-9])|(?<![a-z0-9])([a-z0-9]+)\s*(?:单元|室|号房)|单元\s*([a-z0-9]+)/i;

/** Takes out what stands there, with the small words that lead to it. "For unit B toilet" is still for the toilet. */
function withoutPlace(words: string, { at, end }: Pick<Run, 'at' | 'end'>): string {
  const lead = BEFORE_PLACE.exec(words.slice(0, at))?.[0] ?? '';
  const isForMore = /^for\b/i.test(lead) && /^\s*\p{L}/u.test(words.slice(end));
  const from = at - lead.length + (isForMore ? 'for '.length : 0);
  return without(words, from, end - from);
}

/** From the last one to the first, so that each still stands where it was found. */
const withoutPlaces = (words: string, runs: Pick<Run, 'at' | 'end'>[]): string =>
  runs
    .toSorted((a, b) => b.at - a.at)
    .filter(({ at }, i, all) => i === 0 || at !== all[i - 1]?.at)
    .reduce(withoutPlace, words)
    .replace(/\s+(?:and|&)$/i, '');

const isUnit = (name: string, word: string): boolean =>
  plain(name).replace(/^(unit|apt|apartment)\s+/, '') === plain(word);

/** A unit by its name, such as "unit B" or "Upstairs". `after` is where the name of its building ended. */
function unitsIn(words: string, places: Place[], after: number | null): { run: Run; spots: Spot[] } | null {
  const spotsOf = (name: string): Spot[] =>
    places.flatMap((place) =>
      place.units.filter((unit) => isUnit(unit.name, name)).map(({ id }) => ({ place, unitId: id })),
    );
  const written = UNIT.exec(words);
  const spots = spotsOf(written?.[1] ?? written?.[2] ?? written?.[3] ?? '');
  if (written && spots.length > 0) {
    return { run: { at: written.index, end: written.index + written[0].length, weight: 1 }, spots };
  }
  const next = after === null ? undefined : tokensOf(words).find(({ at }) => at >= after);
  if (next && after !== null && /^[\s,]*$/.test(words.slice(after, next.at))) {
    const right = spotsOf(next.word);
    if (right.length > 0) return { run: { ...next, weight: 1 }, spots: right };
  }
  for (const { units } of places) {
    for (const { name } of units) {
      const at = name.length > 2 ? plain(words).indexOf(plain(name)) : -1;
      if (at >= 0) return { run: { at, end: at + name.length, weight: 1 }, spots: spotsOf(name) };
    }
  }
  return null;
}

/** Every rental that the words fit. More than one when only the unit has a name in there. */
export function placesIn(words: string, places: Place[]): Piece<Spot[]> {
  const tokens = tokensOf(words);
  const runs = places
    .map((place) => {
      const [run] = [place.name, place.street]
        .map((name) => runOf(name, words, tokens))
        .filter((one) => one !== null)
        .toSorted(byWeight);
      return { place, run };
    })
    .filter((one): one is { place: Place; run: Run } => one.run !== undefined);
  const most = Math.max(0, ...runs.map(({ run }) => run.weight));
  const named = runs.filter(({ run }) => run.weight === most);
  const [first] = named;
  if (!first) {
    const unit = unitsIn(words, places, null);
    return unit ? { value: unit.spots, rest: withoutPlace(words, unit.run) } : { value: [], rest: words };
  }
  const whole = named.map(({ place }): Spot => ({ place, unitId: null }));
  const spans = named.map(({ run }) => run);
  const unit = unitsIn(
    words,
    named.map(({ place }) => place),
    first.run.end,
  );
  return unit
    ? { value: unit.spots, rest: withoutPlaces(words, [...spans, unit.run]) }
    : { value: whole, rest: withoutPlaces(words, spans) };
}

/** Names that are also words for a cost, a month, or what somebody does. */
const ALSO_WORDS = new Set(
  `april art august baker banks bill black brook brooks brown bush carpenter cash chase church cook day dawn drew
   field fields frank gene grant gray green guy hall hill hope june keys king lane light long love mark mason may
   painter park parks pat penny pool price ray rice rich rivers rob rose short stone sue summer waters white will
   wood woods young`.split(/\s+/),
);
const WHAT_TENANTS_DO =
  /^\s*(?:(?:has|is|will)\s+)?(?:paid|pays|sent|gave|moved|moves|moving|move|left|leaves|leaving|says|said|付|交|搬|说)/i;

interface Named {
  tenants: { name: string }[];
}

/** Everybody whose name fits best. Two tenants can have the same first name. */
export function tenantsIn<Lease extends Named>(words: string, leases: readonly Lease[]): Piece<Lease[]> {
  const tokens = tokensOf(words);
  const isName = ({ word, at, end }: Token): boolean =>
    !ALSO_WORDS.has(word) ||
    (at === 0 && WHAT_TENANTS_DO.test(words.slice(end))) ||
    /\bfrom\s+$/i.test(words.slice(0, at));
  const spansOf = (name: string): Token[] => {
    if (HAN.test(name)) {
      const at = words.indexOf(name);
      return at < 0 ? [] : [{ word: name, at, end: at + name.length }];
    }
    const own = tokensOf(name).map(({ word }) => word);
    const spans = tokens.filter(({ word }) => word.length > 1 && own.includes(word));
    const isSure = new Set(spans.map(({ word }) => word)).size > 1 || spans.some(isName);
    return isSure ? spans : [];
  };
  const found = leases
    .map((lease) => {
      const each = lease.tenants.map(({ name }) => spansOf(name));
      return { lease, spans: each.flat(), weight: Math.max(0, ...each.map((spans) => spans.length)) };
    })
    .filter(({ weight }) => weight > 0);
  const most = Math.max(0, ...found.map(({ weight }) => weight));
  const best = found.filter(({ weight }) => weight === most);
  if (best.length === 0) return { value: [], rest: words };
  const spans = [...new Map(best.flatMap((one) => one.spans).map((span) => [span.at, span])).values()];
  return { value: best.map(({ lease }) => lease), rest: withoutNames(words, spans) };
}

function withoutNames(words: string, spans: Token[]): string {
  const [first, ...others] = spans.toSorted((a, b) => a.at - b.at);
  if (!first) return words;
  const together = [{ at: first.at, end: first.end }];
  for (const { at, end } of others) {
    const last = together.at(-1);
    if (last && /^\s*(?:and|&|,)?\s*$/i.test(words.slice(last.end, at))) last.end = end;
    else together.push({ at, end });
  }
  return together.reduceRight((left, { at, end }) => {
    const lead = /\bfrom\s+$/i.exec(left.slice(0, at))?.[0].length ?? 0;
    const owner = /^['’]s?(?![a-z])/i.exec(left.slice(end))?.[0].length ?? 0;
    return without(left, at - lead, end - at + lead + owner);
  }, words);
}
