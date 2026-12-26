import { describe, expect, it } from 'vitest';
import { inPageOrder, renamed, splitName } from '../../src/client/file-names.ts';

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

describe('photos of the pages of one paper', () => {
  it.each([
    [
      ['page 10.jpg', 'page 2.jpg', 'page 1.jpg'],
      ['page 1.jpg', 'page 2.jpg', 'page 10.jpg'],
    ],
    [
      ['IMG_4512.JPG', 'IMG_4510.JPG', 'IMG_4511.JPG'],
      ['IMG_4510.JPG', 'IMG_4511.JPG', 'IMG_4512.JPG'],
    ],
  ])('come in the order that a person would put them in: %j', (picked, expected) => {
    expect(inPageOrder(picked.map((name) => ({ name }))).map(({ name }) => name)).toEqual(expected);
  });

  it('stay as they are when a phone gives all of them the same name', () => {
    const photos = [1, 2, 3].map((page) => ({ name: 'image.jpg', page }));
    expect(inPageOrder(photos).map(({ page }) => page)).toEqual([1, 2, 3]);
  });
});
