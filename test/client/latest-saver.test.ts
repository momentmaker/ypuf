import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LatestSaver } from '../../src/client/latest-saver.ts';

describe('saving while somebody goes on working', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** Saves take as long as the test says. */
  const setUp = () => {
    const saved: string[] = [];
    const waiting: { done: () => void; fail: (why?: string) => void }[] = [];
    const saver = new LatestSaver<string>(
      (value) =>
        new Promise<void>((resolve, reject) => {
          saved.push(value);
          waiting.push({ done: resolve, fail: (why = 'No signal') => reject(new Error(why)) });
        }),
      (error) => error instanceof Error && error.message === 'No signal',
    );
    const next = async () => {
      waiting.shift()?.done();
      await vi.advanceTimersByTimeAsync(0);
    };
    return { saver, saved, waiting, next };
  };

  it('waits for a pause, and then only saves the last of it', async () => {
    const { saver, saved } = setUp();
    for (const value of ['a', 'b', 'c']) saver.change(value);
    await vi.advanceTimersByTimeAsync(1000);
    expect(saved).toEqual(['c']);
  });

  it('never has two on their way, so an older one can’t win', async () => {
    const { saver, saved, next } = setUp();
    saver.change('a');
    await vi.advanceTimersByTimeAsync(1000);
    saver.change('b');
    await vi.advanceTimersByTimeAsync(1000);
    const during = [...saved];
    await next();
    expect([during, saved]).toEqual([['a'], ['a', 'b']]);
  });

  it('is done when everything is saved, for whoever leaves', async () => {
    const { saver, saved, next } = setUp();
    saver.change('a');
    const left = saver.flush();
    await vi.advanceTimersByTimeAsync(0);
    await next();
    await left;
    expect([saved, saver.unsaved]).toEqual([['a'], null]);
  });

  it('tries again after a while when there was no signal', async () => {
    const { saver, saved, waiting } = setUp();
    saver.change('a');
    await vi.advanceTimersByTimeAsync(1000);
    waiting.shift()?.fail();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(saved).toEqual(['a', 'a']);
  });

  it('gives up on what can never be saved, until something changes', async () => {
    const { saver, saved, waiting } = setUp();
    saver.change('a');
    await vi.advanceTimersByTimeAsync(1000);
    waiting.shift()?.fail('Not yours');
    await vi.advanceTimersByTimeAsync(60_000);
    const before = [...saved];
    saver.change('b');
    await vi.advanceTimersByTimeAsync(1000);
    expect([before, saved]).toEqual([['a'], ['a', 'b']]);
  });

  it('knows what isn’t saved yet, for whoever comes back', async () => {
    const { saver, next } = setUp();
    saver.change('a');
    const before = saver.unsaved;
    await vi.advanceTimersByTimeAsync(1000);
    const during = saver.unsaved;
    await next();
    expect([before, during, saver.unsaved]).toEqual(['a', 'a', null]);
  });

  it('says so when it couldn’t be saved before leaving', async () => {
    const { saver, waiting } = setUp();
    saver.change('a');
    const left = expect(saver.flush()).rejects.toThrow('No signal');
    await vi.advanceTimersByTimeAsync(0);
    waiting.shift()?.fail();
    await left;
  });
});
