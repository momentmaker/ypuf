import { describe, expect, it } from 'vitest';
import { hasExtras, readTakenAt, takenOn, withTakenAt } from '../src/shared/photo-date.ts';
import { HTML, JPEG, photoFromCamera } from './samples.ts';

const NOW = new Date('2026-12-25T18:00:00Z');

describe('the day a photo was taken', () => {
  it.each([
    ['little', '2019-03-02'],
    ['big', '2019-03-02'],
  ] as const)('is read from a camera that writes the %s end first', (end, day) => {
    expect(takenOn(photoFromCamera({ takenAt: '2019:03:02 14:05:09', end }), NOW)).toBe(day);
  });

  it.each([
    ['a photo without it', JPEG],
    ['something else', HTML],
    ['a clock that was never set', photoFromCamera({ takenAt: '0000:00:00 00:00:00' })],
    ['a clock that wrote no numbers', photoFromCamera({ takenAt: 'ÿÿÿÿÿÿÿÿÿÿÿÿÿÿÿÿÿÿÿ' })],
    ['a day that doesn’t exist', photoFromCamera({ takenAt: '2021:02:30 10:00:00' })],
    ['a clock that is years ahead', photoFromCamera({ takenAt: '2031:01:01 00:00:00' })],
    ['a file that ends too soon', photoFromCamera({ takenAt: '2019:03:02 14:05:09' }).slice(0, 60)],
  ])('is unknown for %s', (_what, bytes) => {
    expect(takenOn(bytes, NOW)).toBeNull();
  });

  it('can be a day ahead, because it’s already tomorrow in some places', () => {
    expect(takenOn(photoFromCamera({ takenAt: '2026:12:26 08:00:00' }), NOW)).toBe('2026-12-26');
  });

  it('isn’t copied when it makes no sense, because then it wouldn’t fit', () => {
    expect(readTakenAt(photoFromCamera({ takenAt: 'yesterday' }))).toBeNull();
  });

  it('goes along with a copy', () => {
    expect(readTakenAt(withTakenAt(JPEG, '2019:03:02 14:05:09'))).toBe('2019:03:02 14:05:09');
  });

  it('is all that goes along', () => {
    // #given
    const copy = withTakenAt(JPEG, '2019:03:02 14:05:09');

    // #when
    const written = copy.length - JPEG.length;

    // #then
    expect(written).toBe(74);
  });
});

describe('what a camera writes into a photo', () => {
  it.each([
    ['there', photoFromCamera({ takenAt: '2019:03:02 14:05:09' }), true],
    ['not there', JPEG, false],
    ['not looked for in other files', HTML, false],
  ])('is %s', (_where, bytes, expected) => {
    expect(hasExtras(bytes)).toBe(expected);
  });
});
