import { describe, expect, it } from 'vitest';
import { renamed, splitName } from '../../src/client/file-names.ts';

describe('the name of a file', () => {
  it.each([
    ['IMG_1234.jpg', 'IMG_1234', '.jpg'],
    ['Lease, St. Elmo.pdf', 'Lease, St. Elmo', '.pdf'],
    ['Kitchen', 'Kitchen', ''],
    ['.jpg', '.jpg', ''],
    ['IMG_0007.HEIC', 'IMG_0007', '.HEIC'],
    ['Plumber 120.50', 'Plumber 120.50', ''],
    ['Lease No.2024', 'Lease No.2024', ''],
  ])('has words and an ending in “%s”', (name, words, ending) => {
    expect(splitName(name)).toEqual({ words, ending });
  });

  it.each([
    ['Kitchen', 'Kitchen.jpg'],
    [' Kitchen.JPG ', 'Kitchen.JPG'],
    ['Kitchen v1.2', 'Kitchen v1.2.jpg'],
  ])('keeps its ending when somebody types “%s”', (typed, expected) => {
    expect(renamed('IMG_1234.jpg', typed)).toBe(expected);
  });
});
