import { describe, expect, it } from 'vitest';
import { ApiError } from '../../src/client/api.ts';
import { aFewAtATime, sendAll } from '../../src/client/many.ts';

const later = () => new Promise((resolve) => setTimeout(resolve, 1));

describe('working through many files', () => {
  it('does a few at a time', async () => {
    // #given
    let running = 0;
    let most = 0;

    // #when
    await aFewAtATime(Array.from({ length: 10 }), async () => {
      running += 1;
      most = Math.max(most, running);
      await later();
      running -= 1;
    });

    // #then
    expect(most).toBe(3);
  });

  it('keeps the order, whichever is done first', async () => {
    const done = await aFewAtATime([3, 1, 2], async (ms) => {
      await new Promise((resolve) => setTimeout(resolve, ms * 3));
      return ms;
    });
    expect(done.map((one) => one.status === 'fulfilled' && one.value)).toEqual([3, 1, 2]);
  });
});

describe('sending many files', () => {
  const file = (name: string) => new File(['x'], name);
  const full = new ApiError('limit_reached', 'There is no room left.');

  it('counts them', async () => {
    const counts: number[] = [];
    await sendAll([file('a'), file('b')], later, (done) => counts.push(done));
    expect(counts).toEqual([1, 2]);
  });

  it('goes on after one fails, and says how many didn’t arrive', async () => {
    // #given
    const arrived: string[] = [];
    const send = async ({ name }: File) => {
      if (name === 'b' || name === 'c') throw full;
      arrived.push(name);
    };

    // #when
    const outcome = await sendAll(['a', 'b', 'c', 'd'].map(file), send).catch((error) => error.message);

    // #then
    expect([arrived, outcome]).toEqual([['a', 'd'], '2 of 4 files didn’t arrive. There is no room left.']);
  });

  it('says why when it was the only one', async () => {
    const outcome = sendAll([file('a')], () => Promise.reject(full));
    await expect(outcome).rejects.toBe(full);
  });
});
