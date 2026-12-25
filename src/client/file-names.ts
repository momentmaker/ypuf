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
