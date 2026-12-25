import { ApiError } from './api.ts';

/** A receipt that is on this device and not in ypuf yet. */
export interface WaitingReceipt {
  id: string;
  userId: string;
  clusterId: string;
  name: string;
  file: Blob;
  addedAt: string;
  /** From an earlier try. It works once, so a second try can't leave two of the same receipt. */
  link: UploadTicket | null;
  /** Why ypuf won't take it. Null while it only waits for a signal. */
  problem: string | null;
}

export interface UploadTicket {
  url: string;
  expiresAt: string;
}

export interface OutboxServer {
  ask: (receipt: WaitingReceipt) => Promise<UploadTicket>;
  send: (url: string, file: Blob) => Promise<unknown>;
}

export interface Store {
  all: () => Promise<WaitingReceipt[]>;
  put: (receipt: WaitingReceipt) => Promise<unknown>;
  remove: (id: string) => Promise<unknown>;
}

interface Owner {
  userId: string;
  clusterId: string;
}

export interface Outbox {
  keep: (owner: Owner, files: File[]) => Promise<void>;
  waitingFor: (userId: string) => Promise<WaitingReceipt[]>;
  /** Stops at the first sign that there is no connection. Never rejects over a receipt. */
  sendAll: (userId: string) => Promise<void>;
  /** Also tries the ones that ypuf wouldn't take. */
  tryAgain: (userId: string) => Promise<void>;
  drop: (id: string) => Promise<void>;
  subscribe: (listener: () => void) => () => void;
}

/** These pass by themselves, so there is nothing to tell anybody. */
const PASSES = ['unreachable', 'unauthenticated', 'internal', 'unavailable', 'too_many_tries'];

export function createOutbox({
  store,
  server,
  now = () => new Date(),
  alone = (work) => work(),
}: {
  store: Store;
  server: OutboxServer;
  now?: () => Date;
  /** Runs one thing at a time. */
  alone?: (work: () => Promise<void>) => Promise<void>;
}): Outbox {
  const listeners = new Set<() => void>();
  const tell = () => {
    for (const listener of listeners) listener();
  };

  async function sendOne(receipt: WaitingReceipt): Promise<void> {
    const old = receipt.link && receipt.link.expiresAt > now().toISOString() ? receipt.link : null;
    const link = old ?? (await server.ask(receipt));
    if (!old) await store.put({ ...receipt, link });
    try {
      await server.send(link.url, receipt.file);
    } catch (error) {
      const hasArrived = old !== null && error instanceof ApiError && error.code === 'not_found';
      if (!hasArrived) throw error;
    }
    await store.remove(receipt.id);
    tell();
  }

  const waitingFor = async (userId: string) =>
    (await store.all())
      .filter((receipt) => receipt.userId === userId)
      .sort((a, b) => a.addedAt.localeCompare(b.addedAt));

  async function sendEach(userId: string): Promise<void> {
    for (const receipt of await waitingFor(userId)) {
      if (receipt.problem !== null) continue;
      try {
        await sendOne(receipt);
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        if (PASSES.includes(error.code)) return;
        await store.put({ ...receipt, link: null, problem: error.message });
        tell();
      }
    }
  }

  const sendAll = (userId: string) => alone(() => sendEach(userId));

  return {
    waitingFor,
    sendAll,
    async keep({ userId, clusterId }, files) {
      const start = now().getTime();
      for (const [i, file] of files.entries()) {
        await store.put({
          id: crypto.randomUUID(),
          userId,
          clusterId,
          name: file.name.slice(0, 200) || 'receipt',
          file,
          addedAt: new Date(start + i).toISOString(),
          link: null,
          problem: null,
        });
      }
      tell();
    },
    async tryAgain(userId) {
      for (const receipt of await waitingFor(userId)) await store.put({ ...receipt, problem: null });
      tell();
      await sendAll(userId);
    },
    async drop(id) {
      await store.remove(id);
      tell();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** For a browser that won't let ypuf keep anything. Gone when the page closes. */
export function inMemory(): Store {
  const receipts = new Map<string, WaitingReceipt>();
  return {
    all: async () => [...receipts.values()],
    put: async (receipt) => receipts.set(receipt.id, receipt),
    remove: async (id) => receipts.delete(id),
  };
}
