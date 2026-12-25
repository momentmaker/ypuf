import { describe, expect, it } from 'vitest';
import { ApiError } from '../../src/client/api.ts';
import { createOutbox, inMemory, type OutboxServer, type WaitingReceipt } from '../../src/client/outbox.ts';

const NOW = new Date('2026-12-24T18:00:00.000Z');
const IN_AN_HOUR = '2026-12-24T19:00:00.000Z';
const AFTER_THAT = new Date('2026-12-24T20:00:00.000Z');

const NO_SIGNAL = new ApiError('unreachable', 'Can’t reach ypuf.');
const photo = (words = 'a photo') => new File([words], 'IMG_1.jpg', { type: 'image/jpeg' });

/** Answers like the server. Each problem in a list is for one call, and then it goes well. */
function setUp({ asking = [], sending = [] }: { asking?: ApiError[]; sending?: ApiError[] } = {}) {
  const asked: string[] = [];
  const sent: string[] = [];
  const server: OutboxServer = {
    async ask({ clusterId, name }) {
      const problem = asking.shift();
      if (problem) throw problem;
      asked.push(`${name} for ${clusterId}`);
      return { url: `/link-${asked.length}`, expiresAt: IN_AN_HOUR };
    },
    async send(url) {
      sent.push(url);
      const problem = sending.shift();
      if (problem) throw problem;
    },
  };
  let now = NOW;
  const outbox = createOutbox({ store: inMemory(), server, now: () => now });
  const waiting = async (userId = 'sam') => (await outbox.waitingFor(userId)).map(({ name }) => name);
  return {
    outbox,
    asked,
    sent,
    waiting,
    later: () => {
      now = AFTER_THAT;
    },
  };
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

  it.each(['unauthenticated', 'internal', 'unavailable', 'too_many_tries'])(
    'waits without a word after %s, because it passes',
    async (code) => {
      const { outbox } = setUp({ asking: [new ApiError(code, 'Not now')] });
      await outbox.keep(sam, [photo()]);
      await outbox.sendAll('sam');
      expect((await outbox.waitingFor('sam')).map(({ problem }) => problem)).toEqual([null]);
    },
  );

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
  const USED = new ApiError('not_found', 'This upload link was already used, or it expired.');

  it('isn’t sent twice, because its link only works once', async () => {
    // #given
    const { outbox, asked, waiting } = setUp({ sending: [NO_SIGNAL, USED] });
    await outbox.keep(sam, [photo()]);
    await outbox.sendAll('sam');
    // #when
    await outbox.sendAll('sam');
    // #then
    expect([asked.length, await waiting()]).toEqual([1, []]);
  });

  it('gets a new link once the old one ran out', async () => {
    // #given
    const { outbox, sent, later } = setUp({ sending: [NO_SIGNAL] });
    await outbox.keep(sam, [photo()]);
    await outbox.sendAll('sam');
    // #when
    later();
    await outbox.sendAll('sam');
    // #then
    expect(sent).toEqual(['/link-1', '/link-2']);
  });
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
