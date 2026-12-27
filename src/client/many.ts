import { t } from '../shared/translate.ts';
import { ApiError } from './api.ts';
import { asApiError, refresh } from './data.ts';

const AT_ONCE = 3;

/** A phone runs out of memory when it opens twenty photos at once. */
export async function aFewAtATime<Item, Result>(
  items: readonly Item[],
  work: (item: Item) => Promise<Result>,
): Promise<PromiseSettledResult<Result>[]> {
  const outcomes: PromiseSettledResult<Result>[] = [];
  const left = items.entries();
  const worker = async () => {
    for (const [i, item] of left) {
      outcomes[i] = await work(item).then(
        (value) => ({ status: 'fulfilled', value }),
        (reason: unknown) => ({ status: 'rejected', reason }),
      );
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  return outcomes;
}

/** Does the same with each. Whatever went through shows, also when something else failed. */
export async function forEachOf<Item>(
  items: readonly Item[],
  work: (item: Item) => Promise<unknown>,
  whenDone: (done: Item[]) => void = () => {},
): Promise<void> {
  const outcomes = await aFewAtATime(items, work);
  whenDone(items.filter((_, i) => outcomes[i]?.status === 'fulfilled'));
  const failure = outcomes.find((one) => one.status === 'rejected');
  if (!failure) return;
  await refresh();
  throw failure.reason;
}

/** Takes back many things. When something fails, the next try goes on with what is left. */
export function takeBackEach<Item>(
  items: readonly Item[],
  takeBack: (item: Item) => Promise<unknown>,
): () => Promise<void> {
  let left = items;
  const unlessGone = (item: Item) =>
    takeBack(item).catch((error: unknown) => {
      if (!(error instanceof ApiError && error.code === 'not_found')) throw error;
    });
  return () =>
    forEachOf(left, unlessGone, (done) => {
      left = left.filter((item) => !done.includes(item));
    });
}

export interface Keeping<Result> {
  /** Sends only the missing ones when somebody tries again. */
  send: (files: readonly File[]) => Promise<void>;
  /** What was made of those that got there so far, from every try. */
  arrived: () => Result[];
}

export function keepingEach<Result>(sendOne: (file: File) => Promise<Result>): Keeping<Result> {
  const arrived = new Map<File, Result>();
  return {
    send: (files) =>
      sendAll(
        files.filter((file) => !arrived.has(file)),
        async (file) => arrived.set(file, await sendOne(file)),
      ),
    arrived: () => [...arrived.values()],
  };
}

/**
 * One that fails doesn't stop the others. `keep` gets what was made of the ones that arrived. Afterwards it says how
 * many didn't, and why.
 */
export async function sendAll<Result>(
  files: readonly File[],
  send: (file: File) => Promise<Result>,
  tell: (done: number) => void = () => {},
  keep: (arrived: Result[]) => Promise<unknown> = async () => {},
): Promise<void> {
  let done = 0;
  const outcomes = await aFewAtATime(files, async (file) => {
    try {
      return await send(file);
    } finally {
      done += 1;
      tell(done);
    }
  });
  const arrived = outcomes.flatMap((one) => (one.status === 'fulfilled' ? [one.value] : []));
  if (arrived.length > 0) await keep(arrived);
  const failures = outcomes.flatMap((one) => (one.status === 'rejected' ? [asApiError(one.reason)] : []));
  const [first] = failures;
  if (first && files.length === 1) throw first;
  if (first) {
    const words = t`${failures.length} of ${files.length} files didn’t arrive. ${first.message}`;
    throw new ApiError(first.code, words);
  }
}
