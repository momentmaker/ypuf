import { env } from 'cloudflare:workers';
import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { browser, ORIGIN, sentEmails, UNDELIVERABLE, WEBSITE } from './browser.ts';
import { HTML, JPEG, PNG, photoOf } from './samples.ts';
import { propertyInput } from './support.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
const cookiesOf = (response: Response) => response.headers.getSetCookie().join('\n');

/** As if the last visit was that many days ago. */
async function awayFor(days: number, email: string): Promise<void> {
  await env.DB.prepare(
    'UPDATE session SET expiresAt = ? WHERE userId = (SELECT id FROM "user" WHERE email = ?)',
  )
    .bind(new Date(Date.now() + (90 - days) * DAY_MS).toISOString(), email)
    .run();
}

describe('signing in', () => {
  it('works with an emailed code and starts with one cluster', async () => {
    const sam = await browser().signIn('first@example.com');
    const account = await sam.op('get_account');
    expect(account.body).toMatchObject({
      user: { email: 'first@example.com' },
      clusters: [{ name: 'My rentals', role: 'admin' }],
      propertyLimit: 3,
    });
  });

  it('refuses a wrong code', async () => {
    const visitor = browser();
    await visitor.requestCode('second@example.com');
    const response = await visitor.enterCode('second@example.com', '000000');
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect((await visitor.op('get_account')).status).toBe(401);
  });

  it('sends the code in the subject so it shows on a lock screen', async () => {
    await browser().requestCode('third@example.com');
    const message = sentEmails.findLast((m) => m.to === 'third@example.com');
    expect(message?.subject).toMatch(/^Your ypuf code is \d{6}$/);
  });

  it('sends no link to somebody who opened ypuf from its icon', async () => {
    const textFor = async (email: string, search?: string) => {
      await browser().requestCode(email, search);
      return sentEmails.findLast((m) => m.to === email)?.text;
    };
    expect(await textFor('fifth@example.com', '?from=icon')).not.toContain('/sign-in#');
    expect(await textFor('sixth@example.com')).toContain('/sign-in#');
  });

  it('says so when the email could not be sent', async () => {
    const response = await browser().requestCode(UNDELIVERABLE);
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      error: { message: "We couldn't send the email. Try again in a few minutes." },
    });
  });

  it('does not store the code where a database reader could use it', async () => {
    await browser().requestCode('fourth@example.com');
    const code = sentEmails.findLast((m) => m.to === 'fourth@example.com')?.subject.slice(-6) ?? 'missing';
    const { results } = await env.DB.prepare('SELECT value FROM verification').all<{ value: string }>();
    expect(results.some((row) => row.value.includes(code))).toBe(false);
  });
});

describe('staying signed in', () => {
  it('lasts for 90 days', async () => {
    const visitor = browser();
    await visitor.requestCode('stays@example.com');
    const code = sentEmails.findLast((m) => m.to === 'stays@example.com')?.subject.slice(-6) ?? 'missing';
    const response = await visitor.enterCode('stays@example.com', code);
    expect(cookiesOf(response)).toContain(`Max-Age=${90 * 24 * 60 * 60}`);
  });

  it.each(['/api/op/get_account', '/api/export'])(
    'starts over in the browser with a visit to %s',
    async (path) => {
      const email = `back${path.length}@example.com`;
      const visitor = await browser().signIn(email);
      const visit = () => (path.includes('/op/') ? visitor.postJson(path, {}) : visitor.fetch(path));
      await awayFor(60, email);
      const first = await visit();
      expect(first.status).toBe(200);
      expect(cookiesOf(first)).toContain(`Max-Age=${90 * 24 * 60 * 60}`);
      expect(cookiesOf(await visit())).toBe('');
    },
  );

  it('ends after 90 days away', async () => {
    const visitor = await browser().signIn('gone@example.com');
    await awayFor(91, 'gone@example.com');
    expect((await visitor.op('get_account')).status).toBe(401);
  });
});

describe('a server that has a bad start', () => {
  /** The sign-in library looks at the database once, when it starts. */
  const failing = (times: number) => {
    let left = times;
    return new Proxy(env.DB, {
      has(db, key) {
        if (left === 0) return key in db;
        left -= 1;
        throw new Error('The database is away');
      },
      get: (db, key) => {
        const value = Reflect.get(db, key, db);
        return typeof value === 'function' ? value.bind(db) : value;
      },
    });
  };

  it('starts again, so that nobody notices', async () => {
    const visitor = browser({ DB: failing(1) });
    const answers = await Promise.all([visitor.op('get_account'), visitor.op('get_account')]);
    expect(answers.map(({ status }) => status)).toEqual([401, 401]);
  });

  it('works again for the next one when even that didn’t help', async () => {
    const visitor = browser({ DB: failing(2) });
    const statuses = [await visitor.op('get_account'), await visitor.op('get_account')].map(
      (one) => one.status,
    );
    expect(statuses).toEqual([500, 401]);
  });
});

describe('an install that is for some people only', () => {
  const PRIVATE = { PEOPLE: 'owner@example.com, Partner@Example.com' };
  const wasSentTo = (email: string) => sentEmails.some((message) => message.to === email);

  it.each(['owner@example.com', 'partner@example.com'])('lets %s in', async (email) => {
    const owner = await browser(PRIVATE).signIn(email);
    expect((await owner.op('get_account')).status).toBe(200);
  });

  it('sends nothing to a stranger, and says why', async () => {
    const response = await browser(PRIVATE).requestCode('stranger@example.com');
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({
      error: { message: 'This ypuf is private. Ask its owner to invite this email address.' },
    });
    expect(wasSentTo('stranger@example.com')).toBe(false);
  });

  it('lets in someone who was invited', async () => {
    const owner = await browser(PRIVATE).signIn('owner@example.com');
    const [cluster] = (await owner.op('get_account')).body.clusters;
    const email = 'bookkeeper@example.com';
    await owner.op('invite_member', { clusterId: cluster.id, email, role: 'viewer' });
    const bookkeeper = await browser(PRIVATE).signIn(email);
    expect((await bookkeeper.op('get_account')).status).toBe(200);
  });

  it('lets in someone who already has an account', async () => {
    await browser().signIn('early@example.com');
    const early = await browser(PRIVATE).signIn('early@example.com');
    expect((await early.op('get_account')).status).toBe(200);
  });
});

describe('the website API', () => {
  it('refuses everyone who is not signed in', async () => {
    const visitor = browser();
    const statuses = [
      (await visitor.op('get_account')).status,
      (await visitor.fetch('/api/export')).status,
      (await visitor.fetch(`/api/files/${crypto.randomUUID()}`)).status,
      (await visitor.fetch(`/api/tax-time/${crypto.randomUUID()}/2026`)).status,
    ];
    expect(statuses).toEqual([401, 401, 401, 401]);
  });

  it('explains a mistake without exposing internals', async () => {
    const sam = await browser().signIn('mistake@example.com');
    const { status, body } = await sam.op('create_cluster', { name: '' });
    expect(status).toBe(400);
    expect(body.error).toMatchObject({ code: 'invalid_input' });
  });

  it('refuses requests sent from another site', async () => {
    const sam = await browser().signIn('csrf@example.com');
    const response = await sam.fetch('/api/op/create_cluster', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
      body: '{"name":"Planted"}',
    });
    expect(response.status).toBe(403);
  });

  it('refuses a plain form post', async () => {
    const sam = await browser().signIn('form@example.com');
    const response = await sam.fetch('/api/op/create_cluster', {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: '{"name":"Planted"}',
    });
    expect(response.status).toBe(400);
  });

  it('answers 404 for an operation that does not exist', async () => {
    const sam = await browser().signIn('unknown@example.com');
    expect((await sam.op('drop_tables')).status).toBe(404);
  });
});

describe('files over the web', () => {
  async function withReceipt(email: string) {
    const sam = await browser().signIn(email);
    const { body: account } = await sam.op('get_account');
    const { body: link } = await sam.op('create_upload', {
      clusterId: account.clusters[0].id,
      kind: 'receipt',
      name: 'Café "receipt".jpg',
    });
    return { sam, link };
  }

  it('uploads and shows a receipt', async () => {
    const { sam, link } = await withReceipt('upload@example.com');
    const uploaded = await browser().fetch(link.uploadUrl, { method: 'PUT', body: JPEG });
    const { id } = await uploaded.json<{ id: string }>();
    const response = await sam.fetch(`/api/files/${id}`);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(JPEG);
    expect(response.headers.get('content-type')).toBe('image/jpeg');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('cache-control')).toContain('private');
  });

  it('never lets a browser keep a receipt together with a renewed sign-in', async () => {
    const { sam, link } = await withReceipt('renewed@example.com');
    const uploaded = await browser().fetch(link.uploadUrl, { method: 'PUT', body: JPEG });
    const { id } = await uploaded.json<{ id: string }>();
    await awayFor(60, 'renewed@example.com');
    const response = await sam.fetch(`/api/files/${id}`);
    expect(cookiesOf(response)).not.toBe('');
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  describe('the small version of a photo', () => {
    const uploaded = async (email: string, bytes: Uint8Array) => {
      const { sam, link } = await withReceipt(email);
      const response = await browser().fetch(link.uploadUrl, { method: 'PUT', body: bytes });
      const { id } = await response.json<{ id: string }>();
      return { sam, id };
    };

    const smallKept = async (id: string) => (await env.FILES.head(`small/${id}`)) !== null;

    it('is a WebP that the browser keeps no longer than the photo itself', async () => {
      const { sam, id } = await uploaded('small@example.com', await photoOf(1600, 1200));
      const small = await sam.fetch(`/api/files/${id}/small`);
      const photo = await sam.fetch(`/api/files/${id}`);
      expect([small.headers.get('content-type'), small.headers.get('cache-control')]).toEqual([
        'image/webp',
        photo.headers.get('cache-control'),
      ]);
    });

    it('is made once, and the same for everybody after that', async () => {
      const { sam, id } = await uploaded('once@example.com', await photoOf(1600, 1200));
      await sam.fetch(`/api/files/${id}/small`);
      await env.FILES.put(`small/${id}`, 'the one from before');
      const again = await sam.fetch(`/api/files/${id}/small`);
      expect(await again.text()).toBe('the one from before');
    });

    it('goes away with the photo', async () => {
      const { sam, id } = await uploaded('gone@example.com', await photoOf(1600, 1200));
      await sam.fetch(`/api/files/${id}/small`);
      const before = await smallKept(id);
      await sam.op('delete_file', { fileId: id });
      const { body: account } = await sam.op('get_account');
      const clusterId = account.clusters[0].id;
      await sam.op('delete_files_for_good', { clusterId, fileIds: [id] });
      expect([before, await smallKept(id)]).toEqual([true, false]);
    });

    it('is the photo itself when it can’t be made smaller', async () => {
      const { sam, id } = await uploaded('broken@example.com', JPEG);
      const response = await sam.fetch(`/api/files/${id}/small`);
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(JPEG);
    });

    it('is a JPEG for a PDF, which can’t hold every kind of photo', async () => {
      const { sam, id } = await uploaded('print@example.com', await photoOf(1600, 1200));
      const response = await sam.fetch(`/api/files/${id}/print`);
      expect(response.headers.get('content-type')).toBe('image/jpeg');
    });

    it('is only made for a PDF of somebody who may see the photo', async () => {
      const { id } = await uploaded('yours@example.com', JPEG);
      const other = await browser().signIn('nosy@example.com');
      expect((await other.fetch(`/api/files/${id}/print`)).status).toBe(404);
    });

    it('is only for people who may see the photo', async () => {
      const { id } = await uploaded('mine@example.com', JPEG);
      const other = await browser().signIn('curious@example.com');
      expect((await other.fetch(`/api/files/${id}/small`)).status).toBe(404);
    });
  });

  it('shows a deleted file to its owner, so that they know what to put back', async () => {
    // #given
    const { sam, link } = await withReceipt('oops@example.com');
    const { id } = await (await browser().fetch(link.uploadUrl, { method: 'PUT', body: JPEG })).json<{
      id: string;
    }>();
    await sam.op('delete_file', { fileId: id });
    const other = await browser().signIn('nosy@example.com');

    // #when
    const statuses = await Promise.all([
      sam.fetch(`/api/files/${id}`),
      sam.fetch(`/api/deleted-files/${id}`),
      other.fetch(`/api/deleted-files/${id}`),
    ]);

    // #then
    expect(statuses.map(({ status }) => status)).toEqual([404, 200, 404]);
  });

  describe('downloading several files', () => {
    const setUp = async (email: string) => {
      const sam = await browser().signIn(email);
      const { body: account } = await sam.op('get_account');
      const add = async (name: string, bytes: Uint8Array) => {
        const { body: link } = await sam.op('create_upload', {
          clusterId: account.clusters[0].id,
          kind: 'photo',
          name,
        });
        const response = await browser().fetch(link.uploadUrl, { method: 'PUT', body: bytes });
        return (await response.json<{ id: string }>()).id;
      };
      return { sam, add };
    };

    it('puts them in one zip, exactly as they are, and none of somebody else’s', async () => {
      // #given
      const { sam, add } = await setUp('several@example.com');
      const other = await setUp('theirs@example.com');
      const ids = [await add('Kitchen.jpg', JPEG), await add('kitchen.jpeg', JPEG), await add('Front', PNG)];
      const theirs = await other.add('Secret.jpg', JPEG);

      // #when
      const response = await sam.fetch(`/api/files.zip?ids=${[...ids, theirs].join(',')}`);

      // #then
      const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
      expect(files).toEqual({ 'Kitchen.jpg': JPEG, 'kitchen (2).jpg': JPEG, 'Front.png': PNG });
    });

    it.each([
      ['nothing', '', 400],
      ['somebody else’s file', 'theirs', 404],
      ['more than a web address holds', 'many', 400],
    ])('refuses %s', async (_what, ids, status) => {
      const { sam } = await setUp(`refused-${status}-${ids}@example.com`);
      const other = await setUp(`other-${status}-${ids}@example.com`);
      const theirs = await other.add('Secret.jpg', JPEG);
      const asked =
        { theirs, many: Array.from({ length: 101 }, () => crypto.randomUUID()).join(',') }[ids] ?? '';
      expect((await sam.fetch(`/api/files.zip?ids=${asked}`)).status).toBe(status);
    });
  });

  it("does not show one person's file to another", async () => {
    const { link } = await withReceipt('owner@example.com');
    const uploaded = await browser().fetch(link.uploadUrl, { method: 'PUT', body: JPEG });
    const { id } = await uploaded.json<{ id: string }>();
    const other = await browser().signIn('other@example.com');
    expect((await other.fetch(`/api/files/${id}`)).status).toBe(404);
  });

  it('refuses a web page sent as a receipt', async () => {
    const { link } = await withReceipt('html@example.com');
    const response = await browser().fetch(link.uploadUrl, { method: 'PUT', body: HTML });
    expect(response.status).toBe(400);
  });

  it("downloads a listing's photos in order, and only for people who may see it", async () => {
    // #given
    const sam = await browser().signIn('listing@example.com');
    const { body: account } = await sam.op('get_account');
    const [{ id: clusterId }] = account.clusters;
    const { body: property } = await sam.op('create_property', propertyInput(clusterId));
    const addPhoto = async (name: string) => {
      const input = { clusterId, kind: 'photo', name, propertyId: property.id };
      const { body: link } = await sam.op('create_upload', input);
      const uploaded = await browser().fetch(link.uploadUrl, { method: 'PUT', body: JPEG });
      return (await uploaded.json<{ id: string }>()).id;
    };
    const [kitchen, front] = [await addPhoto('kitchen.png'), await addPhoto('Front: door.jpg')];
    const listing = { propertyId: property.id, photoIds: [front, kitchen] };
    const { body: created } = await sam.op('create_listing', listing);
    const path = `/api/listings/${created.id}/photos`;
    // #when
    const response = await sam.fetch(path);
    // #then
    const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
    expect(Object.keys(files)).toEqual(['01 Front- door.jpg', '02 kitchen.jpg']);
    const other = await browser().signIn('stranger@example.com');
    expect((await other.fetch(path)).status).toBe(404);
    expect((await browser().fetch(path)).status).toBe(401);
  });

  it('downloads a tax worksheet for a spreadsheet', async () => {
    // #given
    const { sam } = await withReceipt('worksheet@example.com');
    const { clusters } = (await sam.op('get_account')).body;

    // #when
    const response = await sam.fetch(`/api/tax-time/${clusters[0].id}/2026`);

    // #then
    expect(response.headers.get('content-disposition')).toBe('attachment; filename="Tax worksheet 2026.csv"');
    expect(await response.text()).toContain('Tax year 2026');
  });

  it('downloads the tax pack from the link that an AI gets', async () => {
    // #given
    const { sam } = await withReceipt('pack@example.com');
    const { clusters } = (await sam.op('get_account')).body;
    const { body } = await sam.op('get_tax_pack', { clusterId: clusters[0].id, year: 2026 });

    // #when
    const response = await sam.fetch(new URL(body.downloadUrl).pathname);

    // #then
    expect(response.headers.get('content-disposition')).toBe('attachment; filename="ypuf-taxes-2026.zip"');
    expect(Object.keys(unzipSync(new Uint8Array(await response.arrayBuffer())))).toContain('Start here.html');
  });

  it('downloads an export', async () => {
    const { sam } = await withReceipt('export@example.com');
    const { body } = await sam.op('export_everything');
    expect(body.downloadUrl).toBe(`${ORIGIN}/api/export`);
    const response = await sam.fetch('/api/export');
    expect(response.headers.get('content-disposition')).toMatch(
      /^attachment; filename="ypuf-export-\d{4}-\d\d-\d\d\.zip"$/,
    );
    expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(200);
  });
});

describe('the website', () => {
  const open = (path: string) => browser().fetch(path);

  it('is the same file for every page, and the browser works out which one', async () => {
    const response = await open('/properties/abc/edit');
    expect([response.status, await response.text()]).toEqual([200, WEBSITE]);
  });

  it('never takes the place of a file that is missing, which a browser would keep for a year', async () => {
    const response = await open('/assets/App-from-the-next-version.js');
    expect([response.status, response.headers.get('cache-control')]).toEqual([404, 'no-store']);
  });

  it('never takes the place of an answer from the server', async () => {
    expect((await open('/api/nothing-here')).status).toBe(404);
  });

  it.each(['/unit/abc', '/sign/abc', '/home/abc', '/application/abc'])(
    'keeps %s out of search engines',
    async (path) => {
      expect((await open(path)).headers.get('x-robots-tag')).toBe('noindex');
    },
  );
});
