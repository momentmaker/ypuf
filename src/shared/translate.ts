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
 * English, such as an error or a line of the log. There, {0*} in the translation is a value to translate as well, such
 * as a role. Without the star it's a name that somebody typed, which stays as it is.
 */
export interface Dictionary {
  /** For dates and numbers. */
  locale: string;
  words: Readonly<Record<string, string>>;
  fromServer: Readonly<Record<string, string>>;
}

/** Null means English, which needs none. A page that changes language loads again, so this never changes on one. */
let dictionary: Dictionary | null = null;
const patternsOf = new WeakMap<Dictionary, Pattern[]>();

export function speak(words: Dictionary | null): void {
  dictionary = words;
}

/**
 * Writes something in another language than the page, such as a letter in English. `write` can't wait for anything,
 * because everybody shares the dictionary.
 */
export function writeIn<Words>(
  words: Dictionary | null,
  write: () => Words extends Promise<unknown> ? never : Words,
): Words {
  const before = dictionary;
  dictionary = words;
  try {
    return write();
  } finally {
    dictionary = before;
  }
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

type Piece = string | { index: number; isWords: boolean };

function cut(translated: string): Piece[] {
  return translated.split(/(\{\d+\*?\})/).flatMap((piece): Piece[] => {
    const [, index, star] = /^\{(\d+)(\*?)\}$/.exec(piece) ?? [];
    if (index !== undefined) return [{ index: Number(index), isWords: star === '*' }];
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

function patternsIn(words: Dictionary): Pattern[] {
  const known = patternsOf.get(words);
  if (known) return known;
  const patterns = [...toPatterns(words, 'fromServer'), ...toPatterns(words, 'words')].sort(
    (a, b) => b.certainty - a.certainty,
  );
  patternsOf.set(words, patterns);
  return patterns;
}

/** Such as "3 bills paid, 2 repairs done, and 1 lease signed". Null unless every part of it is known. */
function sayList(english: string): string | null {
  for (const between of [/ and /, /, and |, /]) {
    const items = english.split(between);
    if (items.length === 1) continue;
    const said = items.map(say);
    const isKnown = items.every((item, i) => said[i] !== item || !/\p{L}/u.test(item));
    const last = said.pop();
    if (isKnown) return `${said.join('、')}${say('and')}${last}`;
  }
  return null;
}

const ENGLISH_DAY =
  /^(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?) (\d{1,2})(?:, (\d{4}))?$/;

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

const COUNT = /^([\d,.]+) ([a-z][a-z -]*)$/;

/** Such as "3 bills". Null for anything else, such as "Oakline house". */
function sayCount(english: string): string | null {
  const [, count = '', noun = ''] = COUNT.exec(english) ?? [];
  const one = [noun, noun.replace(/s$/, ''), noun.replace(/ies$/, 'y')];
  const translated = one.map((word) => find(`{0} ${word}`)).find((words) => words !== undefined);
  return count !== '' && translated !== undefined ? fill(translated, [count]) : null;
}

const find = (key: string): string | undefined => dictionary?.fromServer[key] ?? dictionary?.words[key];

interface Pattern {
  rule: RegExp;
  pieces: Piece[];
  /** More fixed letters make a surer match. */
  certainty: number;
}

/** Fewer fixed letters than this would match almost anything. A page has more short phrases than the server. */
const FEWEST_LETTERS = { words: 12, fromServer: 3 };

const toPatterns = (words: Dictionary, from: keyof typeof FEWEST_LETTERS): Pattern[] =>
  Object.entries(words[from]).flatMap(([key, translated]) => {
    const fixed = key.split(/\{\d+\}/);
    const isCount = /^\{0\} [a-z -]+$/.test(key);
    const letters = fixed.join('').replace(/\W/g, '').length;
    if (isCount || fixed.length === 1 || letters < FEWEST_LETTERS[from]) return [];
    const rule = fixed
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .reduce((sofar, part) => `${sofar}${sofar.endsWith('Unit ') ? '([\\w-]{1,12})' : '(.+?)'}${part}`);
    return { rule: new RegExp(`^${rule}$`, 's'), pieces: cut(translated), certainty: fixed.join('').length };
  });

/** For a name that somebody may have typed, such as "Property tax". Only what ypuf suggests is translated. */
export const known = (english: string): string => dictionary?.fromServer[english] ?? english;

/** The translation of something the server wrote in English. What it can't place stays as it is. */
export function say(english: string): string {
  if (dictionary === null) return english;
  const whole = find(english) ?? sayDay(english) ?? sayCount(english);
  if (whole !== null) return whole;
  for (const { rule, pieces } of patternsIn(dictionary)) {
    const [, ...values] = rule.exec(english) ?? [];
    if (values.length > 0) return pieces.map((piece) => sayPiece(piece, values)).join('');
  }
  return sayList(english) ?? english;
}

function sayPiece(piece: Piece, values: readonly string[]): string {
  if (typeof piece === 'string') return piece;
  const value = values[piece.index] ?? '';
  return piece.isWords ? say(value) : (sayDay(value) ?? sayCount(value) ?? value);
}

/** Like `say`, for a few lines with a few sentences each. */
export function sayLines(english: string): string {
  if (dictionary === null) return english;
  const sayEach = (text: string, end: RegExp, sayOne: (part: string) => string): string =>
    text
      .split(end)
      .map((part) => {
        const said = sayOne(part);
        return said === part ? `${part} ` : said;
      })
      .join('')
      .trimEnd();
  const saySentence = (sentence: string): string => {
    const said = say(sentence);
    return said === sentence ? sayEach(sentence, /(?<=:) (?=\S)/, say) : said;
  };
  const sayLine = (line: string): string =>
    line.endsWith('”') ? say(line) : sayEach(line, /(?<=[.?!]) (?=\S)/, saySentence);
  return english
    .split('\n')
    .map((line) => (line.startsWith('• ') ? `• ${sayLine(line.slice(2))}` : sayLine(line)))
    .join('\n');
}
