import { describe, expect, it } from 'vitest';
import { isTooHeavy, jpegName } from '../../src/client/photo-weight.ts';
import { JPEG, photoFromCamera } from '../samples.ts';

const MB = 1024 ** 2;
const fromCamera = photoFromCamera({ takenAt: '2019:03:02 14:05:09' });

describe('a photo before it is sent', () => {
  it.each([
    ['as large as a phone makes it', { type: 'image/jpeg', size: 4 * MB, longest: 4032, bytes: JPEG }, true],
    ['many pixels in a small file', { type: 'image/jpeg', size: MB, longest: 4032, bytes: JPEG }, true],
    [
      'small, but says where it was taken',
      { type: 'image/jpeg', size: MB, longest: 1200, bytes: fromCamera },
      true,
    ],
    ['small already', { type: 'image/jpeg', size: MB, longest: 1200, bytes: JPEG }, false],
    ['a small picture of a screen', { type: 'image/png', size: MB, longest: 1200, bytes: JPEG }, false],
    ['a large picture of a screen', { type: 'image/png', size: 3 * MB, longest: 2400, bytes: JPEG }, true],
  ])('is redrawn or not: %s', (_what, photo, expected) => {
    expect(isTooHeavy(photo)).toBe(expected);
  });

  it.each([
    ['IMG_1.png', 'IMG_1.jpg'],
    ['IMG_1.JPEG', 'IMG_1.JPEG'],
    ['Kitchen', 'Kitchen.jpg'],
  ])('is called “%s”, and then “%s”', (before, after) => {
    expect(jpegName(before)).toBe(after);
  });
});
