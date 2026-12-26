import { describe, expect, it } from 'vitest';
import { ApiError } from '../../src/client/api.ts';
import { aFewAtATime, forEachOf, sendAll, takeBackEach } from '../../src/client/many.ts';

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

describe('doing the same with many', () => {
  it('says which ones went through before it says what went wrong', async () => {
    // #given
    const refused = new ApiError('conflict', 'One of your papers needs this PDF.');
    const told: number[][] = [];
    const work = async (one: number) => {
      if (one === 2) throw refused;
    };

    // #when
    const outcome = await forEachOf([1, 2, 3], work, (done) => told.push(done)).catch((error) => error);

    // #then
    expect([told, outcome]).toEqual([[[1, 3]], refused]);
  });
});

describe('taking back many', () => {
  it('goes on with what is left when it failed the first time', async () => {
    // #given
    const asked: string[] = [];
    let isOffline = true;
    const takeBack = takeBackEach(['a', 'b', 'c'], async (one) => {
      asked.push(one);
      if (one === 'b' && isOffline) throw new ApiError('internal', 'No signal.');
    });
    await takeBack().catch(() => {});
    asked.length = 0;
    // #when
    isOffline = false;
    await takeBack();
    // #then
    expect(asked).toEqual(['b']);
  });

  it('is done with one that is gone already', async () => {
    const takeBack = takeBackEach(['a'], async () => {
      throw new ApiError('not_found', 'No such expense.');
    });
    expect(await takeBack()).toBeUndefined();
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

  it('hands on the ones that arrived, also when another didn’t', async () => {
    // #given
    const kept: string[][] = [];
    const send = async ({ name }: File) => {
      if (name === 'b') throw full;
      return name;
    };
    // #when
    await sendAll(['a', 'b', 'c'].map(file), send, undefined, async (names) => kept.push(names)).catch(
      () => {},
    );
    // #then
    expect(kept).toEqual([['a', 'c']]);
  });

  it('says why when it was the only one', async () => {
    const outcome = sendAll([file('a')], () => Promise.reject(full));
    await expect(outcome).rejects.toBe(full);
  });
});
