/** Something found in what a person typed, and their words without it. */
export interface Piece<Value> {
  value: Value;
  rest: string;
}

/** Leaves the period of ".99" alone. */
export const tidy = (words: string): string =>
  words
    .replace(/\s+/g, ' ')
    .replace(/^(?:[\s,;:，。、；：]|\.(?!\d))+/, '')
    .replace(/(\s*[,;:，。、；：]|\s+\.)+\s*$/, '')
    .trim();

export const without = (words: string, at: number, length: number): string =>
  tidy(`${words.slice(0, at).trimEnd()} ${words.slice(at + length).trimStart()}`);

/** Takes out the first match that means something. `read` also gets the words without it. */
export function take<Value>(
  words: string,
  pattern: RegExp,
  read: (match: RegExpExecArray, rest: string) => Value | null,
): Piece<Value> | null {
  const match = pattern.exec(words);
  if (!match) return null;
  const rest = without(words, match.index, match[0].length);
  const value = read(match, rest);
  return value === null ? null : { value, rest };
}
