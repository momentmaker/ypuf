export const LANGUAGES = { en: 'English', zh: '中文' } as const;

export type Language = keyof typeof LANGUAGES;

export const LANGUAGE_IDS = Object.keys(LANGUAGES) as [Language, ...Language[]];

export const isLanguage = (value: unknown): value is Language =>
  typeof value === 'string' && Object.hasOwn(LANGUAGES, value);

/** What the person chose wins. Then the first of their browser's languages that ypuf speaks. */
export function chooseLanguage(chosen: string | null, browser: readonly string[]): Language {
  if (isLanguage(chosen)) return chosen;
  return browser.map((tag) => tag.toLowerCase().split('-')[0]).find(isLanguage) ?? 'en';
}

/**
 * The key is the English in the code, with {0}, {1} where its values go. `fromServer` is for what the server says in
 * English, such as an error or a line of the log.
 */
export interface Dictionary {
  /** For dates and numbers. */
  locale: string;
  words: Readonly<Record<string, string>>;
  fromServer: Readonly<Record<string, string>>;
}

/** Null means English, which needs none. A page that changes language loads again, so this never changes on one. */
let dictionary: Dictionary | null = null;
let patterns: Pattern[] | null = null;

export function speak(words: Dictionary | null): void {
  dictionary = words;
  patterns = null;
}

export const pageLocale = (): string => dictionary?.locale ?? 'en-US';

export const isEnglish = (): boolean => dictionary === null;

type Value = string | number;

export const keyOf = (parts: readonly string[]): string =>
  parts.reduce((key, part, i) => `${key}{${i - 1}}${part}`);

/** The translation of a key, cut at the places where its values go. Null when there is none. */
export function translationOf(parts: readonly string[]): Piece[] | null {
  const translated = dictionary?.words[keyOf(parts)];
  return translated === undefined ? null : cut(translated);
}

type Piece = string | { index: number };

function cut(translated: string): Piece[] {
  return translated.split(/(\{\d+\})/).flatMap((piece): Piece[] => {
    const [, index] = /^\{(\d+)\}$/.exec(piece) ?? [];
    if (index !== undefined) return [{ index: Number(index) }];
    return piece === '' ? [] : [piece];
  });
}

const fill = (translated: string, values: readonly Value[]): string =>
  cut(translated)
    .map((piece) => (typeof piece === 'string' ? piece : (values[piece.index] ?? '')))
    .join('');

/** Words for a person to read, in the language of the page: t`Due ${day}`. */
export function t(parts: TemplateStringsArray, ...values: Value[]): string {
  const translated = dictionary?.words[keyOf(parts)];
  if (translated !== undefined) return fill(translated, values);
  return parts.reduce((text, part, i) => `${text}${values[i - 1]}${part}`);
}

/** Such as "3 bills". A dictionary needs only "{0} bill". */
export function plural(count: number, one: string, many = `${one}s`): string {
  const translated = dictionary?.words[`{0} ${one}`];
  if (translated !== undefined) return fill(translated, [count]);
  return `${count} ${count === 1 ? one : many}`;
}

/** Such as "3 bills paid, 2 repairs done, and 1 lease signed". */
function sayList(english: string): string {
  const [last = '', ...before] = english.split(/, and | and |, /).toReversed();
  if (before.length === 0) return english;
  const said = before.toReversed().map(say);
  const isKnown = [...said, say(last)].every((words) => !english.includes(words));
  return isKnown ? `${said.join('、')}${say('and')}${say(last)}` : english;
}

const ENGLISH_DAY = /^([A-Z][a-z]{2,8}) (\d{1,2})(?:, (\d{4}))?$/;

/** A day in an English sentence, such as "January 31" or "Jan 31, 2027". Null for anything else. */
function sayDay(english: string): string | null {
  const [, month = '', day = '', year] = ENGLISH_DAY.exec(english) ?? [];
  const at = new Date(`${month} ${day}, ${year ?? 2000} UTC`);
  if (month === '' || Number.isNaN(at.getTime())) return null;
  return at.toLocaleDateString(pageLocale(), {
    ...(year && { year: 'numeric' }),
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

interface Pattern {
  rule: RegExp;
  translated: string;
  /** More fixed letters make a surer match. */
  certainty: number;
}

/** Fewer fixed letters than this would match almost anything. */
const FEWEST_LETTERS = 3;

function toPattern([key, translated]: [string, string]): Pattern[] {
  const fixed = key.split(/\{\d+\}/);
  if (fixed.length === 1 || fixed.join('').replace(/\W/g, '').length < FEWEST_LETTERS) return [];
  const escaped = fixed.map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return [
    { rule: new RegExp(`^${escaped.join('(.+?)')}$`, 's'), translated, certainty: fixed.join('').length },
  ];
}

/** For a name that the owner may have typed, such as "Property tax". Only a whole match counts. */
export const known = (english: string): string =>
  dictionary?.fromServer[english] ?? dictionary?.words[english] ?? english;

/** The translation of something the server wrote in English. What it can't place stays as it is. */
export function say(english: string): string {
  if (dictionary === null) return english;
  const known = dictionary.fromServer[english] ?? dictionary.words[english];
  if (known !== undefined) return known;
  const day = sayDay(english);
  if (day !== null) return day;
  patterns ??= Object.entries({ ...dictionary.words, ...dictionary.fromServer })
    .flatMap(toPattern)
    .sort((a, b) => b.certainty - a.certainty);
  for (const { rule, translated } of patterns) {
    const [, ...values] = rule.exec(english) ?? [];
    if (values.length > 0) return fill(translated, values.map(say));
  }
  return sayList(english);
}

/** Like `say`, for a few lines with a few sentences each. */
export function sayLines(english: string): string {
  if (dictionary === null) return english;
  const sayLine = (line: string): string => {
    const whole = say(line);
    return whole === line
      ? line
          .split(/(?<=[.?!:]) (?=\S)/)
          .map(say)
          .join('')
      : whole;
  };
  return english
    .split('\n')
    .map((line) => (line.startsWith('• ') ? `• ${sayLine(line.slice(2))}` : sayLine(line)))
    .join('\n');
}
