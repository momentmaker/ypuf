import { t } from '../shared/translate.ts';
import { ApiError } from './api.ts';
import { asApiError } from './data.ts';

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

/** One that fails doesn't stop the others. Afterwards it says how many didn't arrive, and why. */
export async function sendAll<Result>(
  files: readonly File[],
  send: (file: File) => Promise<Result>,
  tell: (done: number) => void = () => {},
): Promise<Result[]> {
  let done = 0;
  const outcomes = await aFewAtATime(files, async (file) => {
    try {
      return await send(file);
    } finally {
      done += 1;
      tell(done);
    }
  });
  const failures = outcomes.flatMap((one) => (one.status === 'rejected' ? [asApiError(one.reason)] : []));
  const [first] = failures;
  if (first && files.length === 1) throw first;
  if (first) {
    const words = t`${failures.length} of ${files.length} files didn’t arrive. ${first.message}`;
    throw new ApiError(first.code, words);
  }
  return outcomes.flatMap((one) => (one.status === 'fulfilled' ? [one.value] : []));
}
