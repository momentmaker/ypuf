import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { browser, ORIGIN, sentEmails } from './browser.ts';
import { HTML, JPEG } from './samples.ts';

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

  it('does not store the code where a database reader could use it', async () => {
    await browser().requestCode('fourth@example.com');
    const code = sentEmails.findLast((m) => m.to === 'fourth@example.com')?.subject.slice(-6) ?? 'missing';
    const { results } = await env.DB.prepare('SELECT value FROM verification').all<{ value: string }>();
    expect(results.some((row) => row.value.includes(code))).toBe(false);
  });
});

describe('the website API', () => {
  it('refuses everyone who is not signed in', async () => {
    const visitor = browser();
    const statuses = [
      (await visitor.op('get_account')).status,
      (await visitor.fetch('/api/export')).status,
      (await visitor.fetch(`/api/files/${crypto.randomUUID()}`)).status,
    ];
    expect(statuses).toEqual([401, 401, 401]);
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
