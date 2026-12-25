import { askForUpload, sendTo } from './api.ts';
import { createOutbox, inMemory, type Store, type WaitingReceipt } from './outbox.ts';

const DATABASE = 'ypuf';
const RECEIPTS = 'receipts';

const finished = <Result>(request: IDBRequest<Result>): Promise<Result> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

function openDatabase(): Promise<IDBDatabase> {
  const request = indexedDB.open(DATABASE, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(RECEIPTS, { keyPath: 'id' });
  return finished(request);
}

/** Stays on this device until it's sent, even when the page or the phone is closed. */
function onDevice(): Store {
  const backup = inMemory();
  const opened = openDatabase().catch((error: unknown) => {
    console.error('This browser won’t keep receipts', error);
    return null;
  });
  const receipts = async (mode: IDBTransactionMode) =>
    (await opened)?.transaction(RECEIPTS, mode).objectStore(RECEIPTS);
  return {
    async all() {
      const kept = await receipts('readonly');
      return kept ? finished<WaitingReceipt[]>(kept.getAll()) : backup.all();
    },
    async put(receipt) {
      const kept = await receipts('readwrite');
      return kept ? finished(kept.put(receipt)) : backup.put(receipt);
    },
    async remove(id) {
      const kept = await receipts('readwrite');
      return kept ? finished(kept.delete(id)) : backup.remove(id);
    },
  };
}

/** With one bar of signal, a request can hang for minutes. The receipt is safe here, so it tries again later. */
const MS_TO_ASK = 15_000;
const MS_TO_SEND = 120_000;

export const outbox = createOutbox({
  store: onDevice(),
  server: {
    async ask({ clusterId, name, file }) {
      const about = { name, size: file.size };
      const { uploadUrl, expiresAt } = await askForUpload(
        about,
        { clusterId, kind: 'receipt' },
        AbortSignal.timeout(MS_TO_ASK),
      );
      return { url: uploadUrl, expiresAt };
    },
    send: (url, file) => sendTo(url, file, AbortSignal.timeout(MS_TO_SEND)),
  },
  // Two tabs would send the same receipt twice.
  alone: (work) => navigator.locks.request('ypuf-receipts', work),
});
