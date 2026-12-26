/** The part that somebody changes, and the ending that tells a computer what it is. */
export function splitName(name: string): { words: string; ending: string } {
  const [, words = name, ending = ''] = /^(.+)(\.(?:jpe?g|png|webp|hei[cf]|pdf))$/i.exec(name) ?? [];
  return { words, ending };
}

/** Keeps the ending, however somebody types the new name. */
export function renamed(before: string, typed: string): string {
  const { ending } = splitName(before);
  const words = typed.trim();
  return words.toLowerCase().endsWith(ending.toLowerCase()) ? words : words + ending;
}

/** A picker hands photos out in any order, and a later page can change what an earlier one says. */
export const inPageOrder = <Named extends { name: string }>(files: readonly Named[]): Named[] =>
  files.toSorted((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
