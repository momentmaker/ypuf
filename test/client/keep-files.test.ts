import { describe, expect, it, vi } from 'vitest';
import { keepingEach } from '../../src/client/many.ts';

const file = (name: string) => new File(['x'], name);
const [FRONT, BACK] = [file('front.jpg'), file('back.jpg')];

describe('files that go up in more than one try', () => {
  it('only sends those again that didn’t arrive', async () => {
    // #given
    const send = vi.fn(async ({ name }: File) => {
      if (name === 'back.jpg' && send.mock.calls.length <= 2) throw new Error('No signal');
      return name;
    });
    const keep = keepingEach(send);
    await keep([FRONT, BACK]).catch(() => {});
    // #when
    await keep([FRONT, BACK]);
    // #then
    expect(send.mock.calls.map(([{ name }]) => name)).toEqual(['front.jpg', 'back.jpg', 'back.jpg']);
  });

  it('knows everything that arrived, from every try', async () => {
    // #given
    let isDown = true;
    const keep = keepingEach(async ({ name }: File) => {
      if (name === 'back.jpg' && isDown) throw new Error('No signal');
      return name;
    });
    await keep([FRONT, BACK]).catch(() => {});
    isDown = false;
    // #when
    const arrived = await keep([FRONT, BACK]);
    // #then
    expect(arrived).toEqual(['front.jpg', 'back.jpg']);
  });
});
