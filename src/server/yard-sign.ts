import type { Settings } from './settings.ts';

/** Easy to type from a sign. Without vowels, so that it never spells anything, and without what looks alike. */
const LETTERS = 'bcdfghjkmnpqrstvwxz23456789';
const LENGTH = 7;

/** For good, and not a secret: it's printed on a street. */
export function newCode(): string {
  return [...crypto.getRandomValues(new Uint8Array(LENGTH))]
    .map((byte) => LETTERS[byte % LETTERS.length])
    .join('');
}

export const signUrl = ({ appUrl }: Pick<Settings, 'appUrl'>, code: string): string =>
  new URL(`/home/${code}`, appUrl).toString();
