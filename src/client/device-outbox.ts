import { ApiError, askForUpload, sendTo } from './api.ts';
import { createOutbox, orInMemory, type Store, type WaitingReceipt } from './outbox.ts';

const DATABASE = 'ypuf';
const RECEIPTS = 'receipts';

const finished = <Result>(request: IDBRequest<Result>): Promise<Result> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/** A full phone can still say no after every request went well, so nothing is kept before this. */
const landed = (transaction: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
  });

async function openDatabase(): Promise<IDBDatabase> {
  const request = indexedDB.open(DATABASE, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(RECEIPTS, { keyPath: 'id' });
  return finished(request);
}

/** Stays on this device until it's sent, even when the page or the phone is closed. */
function onDevice(): Store {
  let opened: Promise<IDBDatabase> | undefined;

  async function using<Result>(
    mode: IDBTransactionMode,
    work: (receipts: IDBObjectStore) => Promise<Result>,
  ): Promise<Result> {
    const start = async () => {
      opened ??= openDatabase();
      return (await opened).transaction(RECEIPTS, mode);
    };
    // iPhones drop the connection of an app that was in the background for a while.
    const transaction = await start().catch(() => {
      opened = undefined;
      return start();
    });
    const hasLanded = landed(transaction);
    const [result] = await Promise.all([work(transaction.objectStore(RECEIPTS)), hasLanded]);
    return result;
  }

  return {
    all: () => using('readonly', (receipts) => finished<WaitingReceipt[]>(receipts.getAll())),
    get: (id) => using('readonly', (receipts) => finished<WaitingReceipt | undefined>(receipts.get(id))),
    putAll: (all) =>
      using('readwrite', async (receipts) => {
        await Promise.all(all.map((receipt) => finished(receipts.put(receipt))));
      }),
    change: (id, update) =>
      using('readwrite', async (receipts) => {
        const receipt = await finished<WaitingReceipt | undefined>(receipts.get(id));
        if (receipt) await finished(receipts.put(update(receipt)));
        return receipt !== undefined;
      }),
    remove: (id) =>
      using('readwrite', async (receipts) => {
        await finished(receipts.delete(id));
      }),
  };
}

const MS_TO_ASK = 15_000;
/** Slower than this isn't a connection. */
const SLOWEST_BYTES_PER_MS = 20;
const MS_TO_SEND_ANYTHING = 60_000;

export const outbox = createOutbox({
  store: orInMemory(onDevice()),
  server: {
    async ask({ clusterId, expenseId, name, file }) {
      const about = { name, size: file.size };
      const where = { clusterId, kind: 'receipt', ...(expenseId && { expenseId }) } as const;
      try {
        return (await askForUpload(about, where, AbortSignal.timeout(MS_TO_ASK))).uploadUrl;
      } catch (error) {
        // With one bar of signal, a request can hang for minutes. That's as good as none.
        const isHanging = error instanceof ApiError && error.code === 'timeout';
        throw isHanging ? new ApiError('unreachable', error.message) : error;
      }
    },
    send: (link, file) =>
      sendTo(link, file, AbortSignal.timeout(MS_TO_SEND_ANYTHING + file.size / SLOWEST_BYTES_PER_MS)),
  },
  // Two tabs would send the same receipt twice.
  alone: (work) => navigator.locks.request('ypuf-receipts', work),
});
