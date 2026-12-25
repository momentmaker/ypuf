import { ApiError } from './api.ts';

/** A receipt that is on this device and not in ypuf yet. */
export interface WaitingReceipt {
  id: string;
  userId: string;
  clusterId: string;
  /** The expense it belongs to. Without one, it goes to the mailbox. */
  expenseId?: string | undefined;
  name: string;
  file: Blob;
  addedAt: string;
  /** From an earlier try. It takes one file, and says so afterwards. */
  link: string | null;
  /** How often it failed in a way that usually passes. */
  tries: number;
  /** Why ypuf won't take it. Null while it only waits. */
  problem: string | null;
  /** This device had no room for it, so it's gone when the page closes. */
  isOnlyInMemory: boolean;
}

export interface OutboxServer {
  /** Gets a link that takes one file. */
  ask: (receipt: WaitingReceipt) => Promise<string>;
  send: (link: string, file: Blob) => Promise<unknown>;
}

interface Keeping {
  /** Rather fails than keeps a receipt only until the page closes. */
  mustLast?: boolean;
  expenseId?: string;
}

export interface Store {
  all: () => Promise<WaitingReceipt[]>;
  get: (id: string) => Promise<WaitingReceipt | undefined>;
  /** Keeps all of them, or none. */
  putAll: (receipts: WaitingReceipt[], how?: Keeping) => Promise<void>;
  /** Changes one in a single step. Does nothing when it's gone. */
  change: (id: string, update: (receipt: WaitingReceipt) => WaitingReceipt) => Promise<boolean>;
  remove: (id: string) => Promise<void>;
}

export interface Owner {
  userId: string;
  clusterId: string;
}

export interface Outbox {
  keep: (owner: Owner, files: File[], how?: Keeping) => Promise<void>;
  waitingFor: (userId: string) => Promise<WaitingReceipt[]>;
  /** Stops when nobody answers. Never rejects over a receipt. */
  sendAll: (userId: string) => Promise<void>;
  /** Also tries the ones that ypuf wouldn't take. */
  tryAgain: (userId: string) => Promise<void>;
  drop: (id: string) => Promise<void>;
  subscribe: (listener: () => void) => () => void;
}

/** The next receipt wouldn't get any further. */
const NOBODY_ANSWERS = ['unreachable', 'unauthenticated', 'too_many_tries'];
/** These usually pass by themselves, so nobody hears about the first few. */
const USUALLY_PASSES = ['internal', 'unavailable', 'timeout'];
const MOST_TRIES = 5;

interface OutboxParts {
  store: Store;
  server: OutboxServer;
  /** Runs one thing at a time. */
  alone?: (work: () => Promise<void>) => Promise<void>;
}

export function createOutbox({ store, server, alone = (work) => work() }: OutboxParts): Outbox {
  const listeners = new Set<() => void>();
  const tell = () => {
    for (const listener of listeners) listener();
  };

  /** False when the link ran out before anything went through it. */
  async function hasArrivedThrough(link: string, file: Blob): Promise<boolean> {
    try {
      await server.send(link, file);
      return true;
    } catch (error) {
      if (error instanceof ApiError && error.code === 'conflict') return true;
      if (error instanceof ApiError && error.code === 'not_found') return false;
      throw error;
    }
  }

  async function linkFor(receipt: WaitingReceipt): Promise<string> {
    try {
      return await server.ask(receipt);
    } catch (error) {
      const isGone = error instanceof ApiError && error.code === 'not_found';
      if (!isGone || receipt.expenseId === undefined) throw error;
      // Somebody took the expense out again. The receipt goes to the mailbox, so that it isn't lost.
      return server.ask({ ...receipt, expenseId: undefined });
    }
  }

  async function sendOne(id: string): Promise<void> {
    const receipt = await store.get(id);
    if (!receipt) return;
    const { link: oldLink, file } = receipt;
    if (oldLink === null || !(await hasArrivedThrough(oldLink, file))) {
      const link = await linkFor(receipt);
      const isStillHere = await store.change(id, (now) => ({ ...now, link }));
      if (!isStillHere) return;
      await server.send(link, file);
    }
    await store.remove(id);
    tell();
  }

  const waitingFor = async (userId: string) =>
    (await store.all())
      .filter((receipt) => receipt.userId === userId)
      .sort((a, b) => a.addedAt.localeCompare(b.addedAt));

  async function sendEach(userId: string): Promise<void> {
    for (const { id, problem } of await waitingFor(userId)) {
      if (problem !== null) continue;
      try {
        await sendOne(id);
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        const { code, message } = error;
        if (NOBODY_ANSWERS.includes(code)) return;
        await store.change(id, (now) => {
          const tries = now.tries + 1;
          const mayPass = USUALLY_PASSES.includes(code) && tries < MOST_TRIES;
          return { ...now, tries, problem: mayPass ? null : message };
        });
        tell();
      }
    }
  }

  return {
    waitingFor,
    sendAll: (userId) => alone(() => sendEach(userId)),
    async keep({ userId, clusterId }, files, how) {
      const start = Date.now();
      await store.putAll(
        files.map((file, i) => ({
          id: crypto.randomUUID(),
          userId,
          clusterId,
          expenseId: how?.expenseId,
          name: file.name.slice(0, 200) || 'receipt',
          file,
          addedAt: new Date(start + i).toISOString(),
          link: null,
          tries: 0,
          problem: null,
          isOnlyInMemory: false,
        })),
        how,
      );
      tell();
    },
    tryAgain: (userId) =>
      alone(async () => {
        for (const { id, problem } of await waitingFor(userId)) {
          if (problem !== null) await store.change(id, (now) => ({ ...now, tries: 0, problem: null }));
        }
        tell();
        await sendEach(userId);
      }),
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

/** For what a full device has no room for, or a browser that won't let ypuf keep anything. */
export function orInMemory(device: Store): Store {
  const memory = inMemory();
  let hasRefused = false;
  return {
    async all() {
      const kept = await device.all().catch((error: unknown) => {
        // Receipts may be there all the same, and nobody should take them again.
        if (!hasRefused) throw error;
        return [];
      });
      return [...kept, ...(await memory.all())];
    },
    get: async (id) => (await memory.get(id)) ?? device.get(id),
    async putAll(receipts, how) {
      try {
        await device.putAll(receipts);
      } catch (error) {
        if (how?.mustLast) throw error;
        hasRefused = true;
        await memory.putAll(receipts.map((receipt) => ({ ...receipt, isOnlyInMemory: true })));
      }
    },
    change: async (id, update) => (await memory.change(id, update)) || device.change(id, update),
    async remove(id) {
      if (await memory.get(id)) await memory.remove(id);
      else await device.remove(id);
    },
  };
}

/** Gone when the page closes. */
export function inMemory(): Store {
  const receipts = new Map<string, WaitingReceipt>();
  return {
    all: async () => [...receipts.values()],
    get: async (id) => receipts.get(id),
    async putAll(all) {
      for (const receipt of all) receipts.set(receipt.id, receipt);
    },
    async change(id, update) {
      const receipt = receipts.get(id);
      if (receipt) receipts.set(id, update(receipt));
      return receipt !== undefined;
    },
    async remove(id) {
      receipts.delete(id);
    },
  };
}
