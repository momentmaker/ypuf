import { describe, expect, it } from 'vitest';
import { colorAround } from '../../src/client/photo-colors.ts';

/** A picture where every pixel is `[red, green, blue]`, except the ones in `spots`. */
function picture(width: number, height: number, base: number[], spots: Record<string, number[]> = {}) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const color = spots[`${i % width},${Math.floor(i / width)}`] ?? base;
    data.set([...color, 255], i * 4);
  }
  return { width, height, data };
}

describe('the color at a spot of a photo', () => {
  it('is written the way houses keep it', () => {
    expect(colorAround(picture(20, 20, [181, 101, 74]), { x: 10, y: 10 })).toBe('#b5654a');
  });

  it('is what most of the pixels around it are, not the one dark line someone hit', () => {
    const photo = picture(20, 20, [200, 180, 150], { '10,10': [0, 0, 0], '10,11': [0, 0, 0] });
    expect(colorAround(photo, { x: 10, y: 10 })).toBe('#c8b496');
  });

  it('works at the very edge', () => {
    expect(colorAround(picture(20, 20, [10, 20, 30]), { x: 0, y: 19 })).toBe('#0a141e');
  });
});
