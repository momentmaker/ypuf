/**
 * Each stands where something was taken out, so that the order of the sentence stays: "Marcus paid 50" and "paid 50
 * Marcus" are two different things. Nobody can type them.
 */
export const MARK = {
  who: '\uE000',
  fromWho: '\uE001',
  where: '\uE002',
  day: '\uE003',
  laterDay: '\uE004',
  someTime: '\uE005',
  amount: '\uE006',
  way: '\uE007',
} as const;
type Mark = (typeof MARK)[keyof typeof MARK];

const ANY_MARK = /[\uE000-\uE007]/g;
/** Such as the "’s" of "Marcus’s". */
const OWNER = /([\uE000\uE001])\s*['’]s?(?![a-z])/gi;

/** Something found in what a person typed, and their words with a mark where it stood. */
export interface Piece<Value> {
  value: Value;
  rest: string;
}

/** Leaves the period of ".99" alone. */
const tidy = (words: string): string =>
  words
    .replace(/\s+/g, ' ')
    .replace(/^(?:[\s,;:，。、；：]|\.(?!\d))+/, '')
    .replace(/(\s*[,;:，。、；：]|\s+\.)+\s*$/, '')
    .trim();

/** Only the words, for something that they are the name of. */
export const unmarked = (words: string): string => tidy(words.replace(OWNER, '$1').replace(ANY_MARK, ' '));

export const without = (words: string, at: number, length: number, mark: Mark): string =>
  tidy(`${words.slice(0, at).trimEnd()} ${mark} ${words.slice(at + length).trimStart()}`);

/** Takes out the first match that means something. `read` also gets the words without it. */
export function take<Value>(
  words: string,
  pattern: RegExp,
  mark: Mark,
  read: (match: RegExpExecArray, rest: string) => Value | null,
): Piece<Value> | null {
  for (const match of words.matchAll(new RegExp(pattern.source, `${pattern.flags.replace('g', '')}g`))) {
    const rest = without(words, match.index, match[0].length, mark);
    const value = read(match, rest);
    if (value !== null) return { value, rest };
  }
  return null;
}

/** What somebody typed, without what looks like a mark. */
export const asTyped = (typed: string): string => typed.replace(ANY_MARK, ' ').trim();

/** Puts names back where the words need them: "sink leaks since Elena moved out", and not "84.12 for Priya". */
export function withNames(words: string, names: readonly string[]): string {
  let next = 0;
  return words.replace(
    /(\bfor\s+)?([\uE000\uE001])(\s*['’]s?(?![a-z]))?/gi,
    (all: string, lead: string | undefined, mark: string, owner: string | undefined, at: number) => {
      const name = names[next] ?? '';
      next += 1;
      const isFirst = unmarked(words.slice(0, at)) === '';
      const isLast = unmarked(words.slice(at + all.length)) === '';
      if (isFirst || isLast || (lead && !owner)) return ' ';
      return `${lead ?? ''}${mark === MARK.fromWho ? 'from ' : ''}${name}${owner?.trim() ?? ''}`;
    },
  );
}
