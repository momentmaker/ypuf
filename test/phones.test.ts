import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { browser, ORIGIN } from './browser.ts';
import { newPhone, type Phone } from './phone.ts';
import {
  addMember,
  asAgent,
  asPerson,
  createUser,
  errorCode,
  leaseInput,
  propertyInput,
  pushed,
  type TestUser,
} from './support.ts';

async function withPhone(user: TestUser, host?: string): Promise<Phone> {
  const phone = await newPhone(host);
  await asPerson(user)('turn_on_notifications', phone.input);
  return phone;
}

/** What a phone got after it said hello. */
const newsOn = async (phone: Phone) => (await phone.messages(pushed)).slice(1);
const titlesOn = async (phone: Phone) => (await newsOn(phone)).map(({ notification }) => notification.title);

const phonesOf = async (user: TestUser) =>
  (
    await env.DB.prepare('SELECT endpoint FROM phones WHERE user_id = ? ORDER BY created_at, rowid')
      .bind(user.id)
      .all<{ endpoint: string }>()
  ).results.map(({ endpoint }) => endpoint);

const isOn = async (user: TestUser, { endpoint }: Phone) =>
  (await asPerson(user)('get_notifications', { endpoint })).isOn;

describe('turning notifications on', () => {
  it('sends one right away, so that the person sees that it works', async () => {
    // #given
    const sam = await createUser();
    const phone = await newPhone();

    // #when
    await asPerson(sam)('turn_on_notifications', phone.input);

    // #then
    expect(await isOn(sam, phone)).toBe(true);
    expect(await phone.messages(pushed)).toEqual([
      {
        web_push: 8030,
        app_badge: 0,
        notification: {
          title: 'It works',
          body: 'This is how ypuf tells you on this device.',
          navigate: `${ORIGIN}/`,
          lang: 'en-US',
          app_badge: 0,
        },
      },
    ]);
  });

  it('asks for the same key that it signs with', async () => {
    // #given
    const sam = await createUser();
    const phone = await withPhone(sam);

    // #when
    const { publicKey } = await asPerson(sam)('get_notifications', { endpoint: null });

    // #then
    const sent = pushed.find(({ url }) => url === phone.endpoint);
    expect(sent?.headers.get('authorization')).toContain(`k=${publicKey}`);
  });

  it('stays off when the message can’t go out', async () => {
    // #given
    const sam = await createUser();
    const phone = await newPhone();
    const tools = { sendToPushService: async () => new Response('no', { status: 403 }) };

    // #when
    const attempt = asPerson(sam, { tools })('turn_on_notifications', phone.input);

    // #then
    expect(await errorCode(attempt)).toBe('unavailable');
    expect(await phonesOf(sam)).toEqual([]);
  });

  it.each([404, 410])(
    'stays off while nobody there knows the browser, so that it can ask again (%i)',
    async (status) => {
      const sam = await createUser();
      const phone = await newPhone('fcm.googleapis.com');
      const tools = { sendToPushService: async () => new Response('expired', { status }) };
      const attempt = asPerson(sam, { tools })('turn_on_notifications', phone.input);
      expect([await errorCode(attempt), await phonesOf(sam)]).toEqual(['conflict', []]);
    },
  );

  it.each([
    ['somebody’s own server', 'https://push.example.com/abc'],
    ['an address that only looks right', 'https://web.push.apple.com.example.com/abc'],
    ['an address without a lock', 'http://web.push.apple.com/abc'],
  ])('doesn’t write to %s', async (_, endpoint) => {
    const sam = await createUser();
    const { input } = await newPhone();
    const attempt = asPerson(sam)('turn_on_notifications', { ...input, endpoint });
    expect(await errorCode(attempt)).toBe('invalid_input');
  });

  it('takes the browsers that people use', async () => {
    const sam = await createUser();
    const hosts = [
      'web.push.apple.com',
      'fcm.googleapis.com',
      'updates.push.services.mozilla.com',
      'wns2-by3p.notify.windows.com',
    ];
    for (const host of hosts) await withPhone(sam, host);
    expect(await phonesOf(sam)).toHaveLength(hosts.length);
  });

  it('moves with the browser to a new address, without saying hello again', async () => {
    // #given
    const sam = await createUser();
    const [before, after] = [await withPhone(sam), await newPhone()];

    // #when
    await asPerson(sam)('turn_on_notifications', {
      ...after.input,
      replaces: before.endpoint,
      isQuiet: true,
    });

    // #then
    expect(await phonesOf(sam)).toEqual([after.endpoint]);
    expect(await after.messages(pushed)).toEqual([]);
  });

  it('takes the place of what the same browser had before somebody signed out', async () => {
    const sam = await createUser();
    const [before, after] = [await withPhone(sam), await newPhone()];
    await asPerson(sam)('turn_on_notifications', { ...after.input, replaces: before.endpoint });
    expect(await phonesOf(sam)).toEqual([after.endpoint]);
    expect(await after.messages(pushed)).toHaveLength(1);
  });

  it('belongs to whoever turned it on last', async () => {
    // #given
    const [sam, kim] = [await createUser(), await createUser('Kim')];
    const phone = await withPhone(sam);

    // #when
    await asPerson(kim)('turn_on_notifications', phone.input);

    // #then
    expect([await isOn(sam, phone), await isOn(kim, phone)]).toEqual([false, true]);
  });

  it('keeps the newest ten', async () => {
    const sam = await createUser();
    const phones = [];
    for (let i = 0; i < 11; i++) phones.push((await withPhone(sam)).endpoint);
    expect(await phonesOf(sam)).toEqual(phones.slice(1));
  });

  it('is off again with one call, for this device only', async () => {
    // #given
    const sam = await createUser();
    const [pocket, desk] = [await withPhone(sam), await withPhone(sam)];

    // #when
    await asPerson(sam)('turn_off_notifications', { endpoint: pocket.endpoint });

    // #then
    expect([await isOn(sam, pocket), await isOn(sam, desk)]).toEqual([false, true]);
  });

  it('can’t turn off somebody else’s', async () => {
    const [sam, kim] = [await createUser(), await createUser('Kim')];
    const phone = await withPhone(sam);
    await asPerson(kim)('turn_off_notifications', { endpoint: phone.endpoint }).catch(() => {});
    expect(await isOn(sam, phone)).toBe(true);
  });

  it('isn’t there in a demo, where nothing goes out', async () => {
    const sam = await createUser();
    const phone = await newPhone();
    const attempt = asPerson(sam, { vars: { DEMO: 'on' } })('turn_on_notifications', phone.input);
    expect(await errorCode(attempt)).toBe('forbidden');
    expect(await phone.messages(pushed)).toEqual([]);
  });
});

async function withTenants() {
  const sam = await createUser();
  const call = asPerson(sam);
  const { clusterId } = sam;
  const { id: propertyId } = await call('create_property', propertyInput(clusterId, { nickname: 'Creek' }));
  const { id: leaseId } = await call('create_lease', leaseInput(propertyId));
  const helper = await createUser('Helper');
  const viewer = await createUser('Viewer');
  await addMember(clusterId, helper, 'manager');
  await addMember(clusterId, viewer, 'viewer');
  return { sam, helper, viewer, call, clusterId, propertyId, leaseId };
}

describe('a report that can’t wait', () => {
  async function withSticker() {
    const all = await withTenants();
    const { id: stickerId } = await all.call('create_sticker', { propertyId: all.propertyId });
    const [sticker] = await all.call('list_stickers', { clusterId: all.clusterId });
    const report = (fields: object) =>
      browser().postJson(`/api${new URL(sticker.url).pathname}/reports`, {
        title: 'Water under the sink',
        photos: 0,
        isUrgent: true,
        ...fields,
      });
    return { ...all, stickerId, report };
  }

  it('is on the phone of everyone who can do something about it, each in their language', async () => {
    // #given
    const { sam, helper, viewer, report, call, clusterId } = await withSticker();
    const [mine, theirs, onlyLooks] = [
      await withPhone(sam),
      await withPhone(helper),
      await withPhone(viewer),
    ];
    await asPerson(helper)('set_language', { language: 'zh' });

    // #when
    await report({ name: 'Dana' });

    // #then
    const [repair] = await call('list_repairs', { clusterId });
    expect(await newsOn(mine)).toMatchObject([
      {
        notification: {
          title: 'Can’t wait: Water under the sink',
          body: 'From Dana at Creek',
          navigate: `${ORIGIN}/repairs/${repair.id}`,
        },
      },
    ]);
    expect(await newsOn(theirs)).toMatchObject([
      { notification: { title: '不能等：Water under the sink', body: 'Creek，Dana' } },
    ]);
    expect(await titlesOn(onlyLooks)).toEqual([]);
  });

  it('goes ahead of everything else, and is worth waking a phone for', async () => {
    const { sam, report } = await withSticker();
    const phone = await withPhone(sam);
    await report({});
    const [, sent] = pushed.filter(({ url }) => url === phone.endpoint);
    expect([sent?.headers.get('urgency'), sent?.headers.get('ttl')]).toEqual(['high', '86400']);
  });

  it('brings the number for the icon along', async () => {
    const { sam, report, call } = await withSticker();
    const phone = await withPhone(sam);
    await report({});
    const { homes } = await call('get_home', { today: '2026-12-23' });
    const asking = homes[0].needs.filter((need: { waitsUntil: string | null }) => need.waitsUntil === null);
    const [message] = await newsOn(phone);
    expect(asking.length).toBeGreaterThan(0);
    expect([message.app_badge, message.notification.app_badge]).toEqual([asking.length, asking.length]);
  });

  it('stays quiet when it can wait', async () => {
    const { sam, report } = await withSticker();
    const phone = await withPhone(sam);
    await report({ isUrgent: false });
    expect(await newsOn(phone)).toEqual([]);
  });

  it.each([
    ['forgets a phone that is gone', 'gone', 25, 1],
    ['keeps a new one that isn’t known there yet', 'gone', 23, 2],
    ['keeps one that can’t be reached right now', 'broken', 25, 2],
  ])('counts all the same, and %s', async (_, ending, hours, left) => {
    // #given
    const { sam, report, call, clusterId } = await withSticker();
    const [first, second] = [await withPhone(sam), await withPhone(sam)];
    await env.DB.prepare(
      `UPDATE phones SET endpoint = endpoint || '-${ending}', created_at = ? WHERE endpoint = ?`,
    )
      .bind(new Date(Date.now() - hours * 60 * 60 * 1000).toISOString(), first.endpoint)
      .run();

    // #when
    const { status } = await report({});

    // #then
    expect([status, (await call('list_repairs', { clusterId })).length]).toEqual([201, 1]);
    expect(await titlesOn(second)).toHaveLength(1);
    expect(await phonesOf(sam)).toHaveLength(left);
  });
});

describe('rent that came in', () => {
  const payment = { paidOn: '2026-12-22', amount: '1850.00' };

  it('tells everyone else who runs the place, and not whoever wrote it down', async () => {
    // #given
    const { sam, helper, viewer, leaseId } = await withTenants();
    const [mine, theirs, onlyLooks] = [
      await withPhone(sam),
      await withPhone(helper),
      await withPhone(viewer),
    ];

    // #when
    await asPerson(helper)('record_payment', { leaseId, ...payment });

    // #then
    expect(await newsOn(mine)).toMatchObject([
      {
        notification: {
          title: 'Rent came in: $1,850.00',
          body: 'From Dana Ruiz at Creek. Helper wrote it down.',
          navigate: `${ORIGIN}/leases/${leaseId}`,
        },
      },
    ]);
    expect([await newsOn(theirs), await newsOn(onlyLooks)]).toEqual([[], []]);
  });

  it('tells a person what their own AI wrote down', async () => {
    const { sam, leaseId } = await withTenants();
    const phone = await withPhone(sam);
    await asAgent(sam)('record_payment', { leaseId, ...payment });
    const [message] = await newsOn(phone);
    expect(message.notification.body).toBe('From Dana Ruiz at Creek. Claude wrote it down.');
  });

  it('is in the books even when ypuf can’t find out whom to tell', async () => {
    // #given
    const { helper, leaseId } = await withTenants();
    const prepare = (sql: string) => {
      if (sql.includes('SELECT user_id AS id FROM memberships')) throw new Error('The database is away');
      return env.DB.prepare(sql);
    };
    const db = { prepare, batch: env.DB.batch.bind(env.DB) } as unknown as D1Database;

    // #when
    const saved = await asPerson(helper, { tools: { db } })('record_payment', { leaseId, ...payment });

    // #then
    const { entries } = await asPerson(helper)('get_lease', { leaseId });
    expect(entries.map(({ id }: { id: string }) => id)).toContain(saved.id);
  });

  it('stays short enough to go out, however many people pay', async () => {
    // #given
    const { sam, helper, call, leaseId } = await withTenants();
    const tenants = Array.from({ length: 12 }, (_, i) => ({ name: `${'Long'.repeat(20)} Name ${i}` }));
    await call('update_lease', { leaseId, tenants });
    const phone = await withPhone(sam);

    // #when
    await asPerson(helper)('record_payment', { leaseId, ...payment });

    // #then
    const [{ notification } = { notification: null }] = await newsOn(phone);
    expect([notification.body.length <= 200, notification.body.endsWith('…')]).toEqual([true, true]);
  });

  it('stays quiet about old payments that somebody brings in', async () => {
    const { sam, leaseId } = await withTenants();
    const phone = await withPhone(sam);
    await asAgent(sam)('record_payment', { leaseId, ...payment, paidOn: '2026-12-15' });
    expect(await newsOn(phone)).toEqual([]);
  });

  it('says it once for everything that somebody settles from the bank', async () => {
    // #given
    const { sam, helper, call, clusterId, leaseId } = await withTenants();
    const { id: oak } = await call('create_property', propertyInput(clusterId, { street: '2 Oak St' }));
    const lee = { tenants: [{ name: 'Lee Park' }] };
    const { id: otherLeaseId } = await call('create_lease', leaseInput(oak, lee));
    const phone = await withPhone(sam);
    const as = asPerson(helper);
    const lines = ['DANA', 'LEE'].map((who) => ({
      postedOn: '2026-12-22',
      amount: '1850.00',
      description: `ZELLE FROM ${who}`,
    }));
    await as('import_bank_lines', { clusterId, lines });
    const { lines: open } = await as('list_bank_lines', { clusterId, status: 'open' });
    const lineOf = (who: string) =>
      open.find(({ description }: { description: string }) => description.endsWith(who)).id;

    // #when
    await as('settle_bank_lines', {
      clusterId,
      decisions: [
        { lineId: lineOf('DANA'), as: 'rent', leaseId },
        { lineId: lineOf('LEE'), as: 'rent', leaseId: otherLeaseId },
      ],
    });

    // #then
    expect(await newsOn(phone)).toMatchObject([
      {
        notification: {
          title: 'Rent came in: $3,700.00',
          body: 'From Dana Ruiz and Lee Park. Helper wrote it down.',
          navigate: `${ORIGIN}/rent`,
        },
      },
    ]);
  });
});
