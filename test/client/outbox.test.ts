import { describe, expect, it } from 'vitest';
import { ApiError } from '../../src/client/api.ts';
import {
  createOutbox,
  inMemory,
  type OutboxServer,
  orInMemory,
  type Store,
  type WaitingReceipt,
} from '../../src/client/outbox.ts';

const NO_SIGNAL = new ApiError('unreachable', 'Can’t reach ypuf.');
const photo = (words = 'a photo') => new File([words], 'IMG_1.jpg', { type: 'image/jpeg' });

/** Answers like the server. Each problem in a list is for one call, and then it goes well. */
function setUp({ asking = [], sending = [] }: { asking?: ApiError[]; sending?: ApiError[] } = {}) {
  const asked: string[] = [];
  const sent: string[] = [];
  const server: OutboxServer = {
    async ask({ clusterId, name, expenseId }) {
      const problem = asking.shift();
      if (problem) throw problem;
      asked.push(`${name} for ${expenseId ?? clusterId}`);
      return `/link-${asked.length}`;
    },
    async send(url) {
      sent.push(url);
      const problem = sending.shift();
      if (problem) throw problem;
    },
  };
  const store = inMemory();
  const outbox = createOutbox({ store, server });
  const waiting = async (userId = 'sam') => (await outbox.waitingFor(userId)).map(({ name }) => name);
  return { outbox, store, server, asked, sent, waiting };
}

const sam = { userId: 'sam', clusterId: 'rentals' };

describe('a receipt on its way', () => {
  it('goes up and leaves the phone', async () => {
    // #given
    const { outbox, asked, sent, waiting } = setUp();
    await outbox.keep(sam, [photo()]);
    // #when
    await outbox.sendAll('sam');
    // #then
    expect([asked, sent, await waiting()]).toEqual([['IMG_1.jpg for rentals'], ['/link-1'], []]);
  });

  it('waits on the phone when there is no signal', async () => {
    const { outbox, waiting } = setUp({ asking: [NO_SIGNAL] });
    await outbox.keep(sam, [photo()]);
    await outbox.sendAll('sam');
    expect(await waiting()).toEqual(['IMG_1.jpg']);
  });

  it('goes up the next time', async () => {
    const { outbox, waiting } = setUp({ asking: [NO_SIGNAL] });
    await outbox.keep(sam, [photo()]);
    await outbox.sendAll('sam');
    await outbox.sendAll('sam');
    expect(await waiting()).toEqual([]);
  });

  it('doesn’t try the others while there is no signal', async () => {
    const { outbox, sent } = setUp({ sending: [NO_SIGNAL] });
    await outbox.keep(sam, [photo(), photo(), photo()]);
    await outbox.sendAll('sam');
    expect(sent).toHaveLength(1);
  });

  it.each(['unauthenticated', 'internal', 'unavailable', 'too_many_tries', 'timeout'])(
    'waits without a word after %s, because it passes',
    async (code) => {
      const { outbox } = setUp({ asking: [new ApiError(code, 'Not now')] });
      await outbox.keep(sam, [photo()]);
      await outbox.sendAll('sam');
      expect((await outbox.waitingFor('sam')).map(({ problem }) => problem)).toEqual([null]);
    },
  );

  it('goes to its expense, when it has one', async () => {
    const { outbox, asked } = setUp();
    await outbox.keep(sam, [photo()], { expenseId: 'paint' });
    await outbox.sendAll('sam');
    expect(asked).toEqual(['IMG_1.jpg for paint']);
  });

  it('goes to the mailbox when its expense is gone', async () => {
    // #given
    const { outbox, asked, waiting } = setUp({ asking: [new ApiError('not_found', 'No such expense')] });
    await outbox.keep(sam, [photo()], { expenseId: 'paint' });
    // #when
    await outbox.sendAll('sam');
    // #then
    expect([asked, await waiting()]).toEqual([['IMG_1.jpg for rentals'], []]);
  });

  it('is only for the person who took it', async () => {
    // #given
    const { outbox, sent, waiting } = setUp();
    await outbox.keep(sam, [photo()]);
    // #when
    await outbox.sendAll('bo');
    // #then
    expect([sent, await waiting('bo'), await waiting('sam')]).toEqual([[], [], ['IMG_1.jpg']]);
  });
});

describe('a receipt whose answer got lost', () => {
  const USED = new ApiError('conflict', 'This upload link was already used.');
  const EXPIRED = new ApiError('not_found', 'This upload link expired.');

  it('isn’t sent twice, because its link says that it was used', async () => {
    // #given
    const { outbox, asked, waiting } = setUp({ sending: [NO_SIGNAL, USED] });
    await outbox.keep(sam, [photo()]);
    await outbox.sendAll('sam');
    // #when
    await outbox.sendAll('sam');
    // #then
    expect([asked.length, await waiting()]).toEqual([1, []]);
  });

  it('is never taken for one that arrived when its link only ran out', async () => {
    // #given
    const { outbox, sent, waiting } = setUp({ sending: [NO_SIGNAL, EXPIRED] });
    await outbox.keep(sam, [photo()]);
    await outbox.sendAll('sam');
    // #when
    await outbox.sendAll('sam');
    // #then
    expect([sent, await waiting()]).toEqual([['/link-1', '/link-1', '/link-2'], []]);
  });

  it('stays on the phone when the person may not add receipts any more', async () => {
    // #given
    const { outbox, store, server } = setUp({ sending: [NO_SIGNAL, EXPIRED] });
    await outbox.keep(sam, [photo()]);
    await outbox.sendAll('sam');
    server.ask = async () => {
      throw new ApiError('forbidden', 'This needs the manager role.');
    };
    // #when
    await outbox.sendAll('sam');
    // #then
    expect((await store.all()).map(({ problem }) => problem)).toEqual(['This needs the manager role.']);
  });
});

describe('several receipts', () => {
  const TOO_SLOW = new ApiError('timeout', 'Too slow.');
  const BROKEN = new ApiError('internal', 'Something went wrong on our side.');
  const names = (count: number) => Array.from({ length: count }, (_, i) => new File(['x'], `${i + 1}.jpg`));

  it.each([
    ['one that takes too long', TOO_SLOW],
    ['one that the server trips over', BROKEN],
  ])('aren’t held up by %s', async (_, problem) => {
    const { outbox, waiting } = setUp({ sending: [problem] });
    await outbox.keep(sam, names(3));
    await outbox.sendAll('sam');
    expect(await waiting()).toEqual(['1.jpg']);
  });

  it('say so about one that never gets through', async () => {
    const { outbox } = setUp({ sending: Array(5).fill(BROKEN) });
    await outbox.keep(sam, [photo()]);
    for (let i = 0; i < 4; i++) await outbox.sendAll('sam');
    const early = (await outbox.waitingFor('sam'))[0]?.problem;
    await outbox.sendAll('sam');
    expect([early, (await outbox.waitingFor('sam'))[0]?.problem]).toEqual([null, BROKEN.message]);
  });

  it('are all kept or none, so that trying again can’t add some of them twice', async () => {
    // #given
    const { outbox, store, waiting } = setUp();
    const putAll = store.putAll;
    store.putAll = async () => {
      throw new Error('There is no room on this phone');
    };
    await outbox.keep(sam, names(3)).catch(() => {});
    store.putAll = putAll;
    // #when
    await outbox.keep(sam, names(3));
    // #then
    expect(await waiting()).toEqual(['1.jpg', '2.jpg', '3.jpg']);
  });

  it('don’t send one that was thrown away meanwhile', async () => {
    // #given
    const { outbox, server, sent, waiting } = setUp();
    await outbox.keep(sam, names(2));
    const second = (await outbox.waitingFor('sam'))[1]?.id ?? '';
    const { send } = server;
    server.send = async (url, file) => {
      await outbox.drop(second);
      return send(url, file);
    };
    // #when
    await outbox.sendAll('sam');
    // #then
    expect([sent, await waiting()]).toEqual([['/link-1'], []]);
  });

  it('don’t bring back one that was thrown away while it was failing', async () => {
    // #given
    const { outbox, server, waiting } = setUp();
    await outbox.keep(sam, [photo()]);
    const [only] = await outbox.waitingFor('sam');
    server.send = async () => {
      await outbox.drop(only?.id ?? '');
      throw new ApiError('limit_reached', 'There is no room left.');
    };
    // #when
    await outbox.sendAll('sam');
    // #then
    expect(await waiting()).toEqual([]);
  });
});

describe('a phone without room for a receipt', () => {
  const NO_ROOM = new Error('There is no room on this phone');
  const say = async () => {
    throw NO_ROOM;
  };
  const withoutRoom = (sending: ApiError[] = []) => {
    const { server, sent } = setUp({ sending });
    const store: Store = { all: say, get: say, putAll: say, change: say, remove: say };
    return { outbox: createOutbox({ store: orInMemory(store), server }), sent };
  };

  it('still sends it while there is a signal', async () => {
    const { outbox, sent } = withoutRoom();
    await outbox.keep(sam, [photo()]);
    await outbox.sendAll('sam');
    expect([sent, await outbox.waitingFor('sam')]).toEqual([['/link-1'], []]);
  });

  it('says that ypuf has to stay open while it waits', async () => {
    const { outbox } = withoutRoom([NO_SIGNAL]);
    await outbox.keep(sam, [photo()]);
    await outbox.sendAll('sam');
    expect(await outbox.waitingFor('sam')).toMatchObject([{ isOnlyInMemory: true }]);
  });

  it('never says that nothing waits when it only can’t look', async () => {
    const { outbox } = withoutRoom();
    await expect(outbox.waitingFor('sam')).rejects.toBe(NO_ROOM);
  });

  it('says no at once when there is no signal, because nothing would be left of it', async () => {
    const { outbox } = withoutRoom();
    const attempt = outbox.keep(sam, [photo()], { mustLast: true });
    await expect(attempt).rejects.toBe(NO_ROOM);
  });
});

it('sends each receipt once when somebody taps Send now in the middle', async () => {
  // #given
  const queue: Promise<void>[] = [];
  const { store, server, asked } = setUp();
  const outbox = createOutbox({
    store,
    server,
    alone: (work) => {
      const turn = (queue.at(-1) ?? Promise.resolve()).then(work);
      queue.push(turn.catch(() => {}));
      return turn;
    },
  });
  await outbox.keep(sam, [photo()]);
  // #when
  await Promise.all([outbox.sendAll('sam'), outbox.tryAgain('sam')]);
  // #then
  expect(asked).toHaveLength(1);
});

describe('a receipt that ypuf won’t take', () => {
  const FULL = new ApiError('limit_reached', 'There is no room left for this file.');
  const refused = async () => {
    const given = setUp({ sending: [FULL] });
    await given.outbox.keep(sam, [photo()]);
    await given.outbox.sendAll('sam');
    const [receipt] = await given.outbox.waitingFor('sam');
    return { ...given, receipt: receipt as WaitingReceipt };
  };

  it('stays and says why, because it may be the only copy', async () => {
    expect((await refused()).receipt.problem).toBe('There is no room left for this file.');
  });

  it('doesn’t hold up the others', async () => {
    const { outbox, waiting } = setUp({ sending: [FULL] });
    await outbox.keep(sam, [photo(), new File(['x'], 'second.jpg')]);
    await outbox.sendAll('sam');
    expect(await waiting()).toEqual(['IMG_1.jpg']);
  });

  it('isn’t tried again by itself', async () => {
    const { outbox, sent } = await refused();
    await outbox.sendAll('sam');
    expect(sent).toHaveLength(1);
  });

  it('is tried again when the person asks', async () => {
    const { outbox, waiting } = await refused();
    await outbox.tryAgain('sam');
    expect(await waiting()).toEqual([]);
  });

  it('can be thrown away', async () => {
    const { outbox, receipt, waiting } = await refused();
    await outbox.drop(receipt.id);
    expect(await waiting()).toEqual([]);
  });
});

it('tells the page whenever something changes', async () => {
  const { outbox } = setUp();
  let told = 0;
  outbox.subscribe(() => {
    told += 1;
  });
  await outbox.keep(sam, [photo()]);
  const afterKeeping = told;
  await outbox.sendAll('sam');
  expect([afterKeeping > 0, told > afterKeeping]).toEqual([true, true]);
});
