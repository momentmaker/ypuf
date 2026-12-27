export interface Span {
  at: number;
  end: number;
}

export interface Token extends Span {
  /** In small letters, without accents. */
  word: string;
}

export const HAN = /\p{Script=Han}/u;
const LETTER = /[\p{Script=Latin}\p{N}]/u;

/** Keeps the length, so that a place in one is the same place in the other. */
export const plain = (words: string): string =>
  words.replace(/\p{L}/gu, (letter) => letter.normalize('NFD').charAt(0).toLowerCase());

export const tokensOf = (words: string): Token[] =>
  [...plain(words).matchAll(/[\p{Script=Latin}\p{N}]+/gu)].map(({ 0: word, index }) => ({
    word,
    at: index,
    end: index + word.length,
  }));

/** Where a name stands in the words, and not in a longer word or in a number. */
export function spanOf(name: string, words: string): Span | null {
  const all = plain(words);
  for (let at = all.indexOf(plain(name)); at >= 0; at = all.indexOf(plain(name), at + 1)) {
    const end = at + name.length;
    const isWhole =
      HAN.test(name) ||
      (!LETTER.test(all.charAt(at - 1)) && !LETTER.test(all.charAt(end)) && !/^[.,]\d/.test(all.slice(end)));
    if (isWhole) return { at, end };
  }
  return null;
}

/** Stores that the owner paid before. Those with one word in their name could also be anything else. */
export const storesIn = (words: string, stores: readonly string[]): Span[] =>
  [...new Set(stores)]
    .filter((store) => tokensOf(store).length > 1)
    .flatMap((store) => spanOf(store, words) ?? []);

export const isInside = ({ at, end }: Span, spans: readonly Span[]): boolean =>
  spans.some((span) => at >= span.at && end <= span.end);
