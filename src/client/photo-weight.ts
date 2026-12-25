import { hasExtras } from '../shared/photo-date.ts';
import { splitName } from './file-names.ts';

/** Enough to zoom in on a scratch in the floor. */
export const LONGEST_SIDE = 2560;
const LIGHT_BYTES = 1.5 * 1024 ** 2;

interface PhotoFacts {
  type: string;
  size: number;
  /** In pixels. */
  longest: number;
  bytes: Uint8Array;
}

export const isTooHeavy = ({ type, size, longest, bytes }: PhotoFacts): boolean =>
  longest > LONGEST_SIDE || size > LIGHT_BYTES || (type === 'image/jpeg' && hasExtras(bytes));

export function jpegName(name: string): string {
  const { words, ending } = splitName(name);
  return /^\.jpe?g$/i.test(ending) ? name : `${words}.jpg`;
}
