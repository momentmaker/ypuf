import { env } from 'cloudflare:workers';
import { describe, expect, it, vi } from 'vitest';
import type { SignedLease } from '../src/server/lease-reader.ts';
import { leasePagesIn, readLeaseFor } from '../src/server/lease-reading.ts';
import type { LeaseRead } from '../src/shared/lease-reading.ts';
import { browser } from './browser.ts';
import { JPEG, PDF } from './samples.ts';
import { asPerson, contextFor, createUser, errorCode, PAPER_LEASE_READ } from './support.ts';

const TWO_A_MONTH = { RECEIPT_READS_PER_MONTH: '2' } as never;
const page = (mark = 0) => new Uint8Array([...JPEG, mark]);

type ReadLease = (lease: SignedLease) => Promise<LeaseRead>;

async function setUp({
  vars = {},
  readLease = async () => PAPER_LEASE_READ,
}: {
  vars?: object;
  readLease?: ReadLease | null;
} = {}) {
  const sam = await createUser();
  const call = asPerson(sam);
  const actor = { userId: sam.id, agentName: null, canWrite: true };
  const read = () => readLeaseFor({ ...contextFor(actor, undefined, vars), readLease }, [page().buffer]);
  const reading = async () => (await call('get_receipt_reading')).reading;
  return { sam, call, read, reading };
}

const formOf = (...pages: Uint8Array<ArrayBuffer>[]): FormData => {
  const form = new FormData();
  for (const one of pages) form.append('page', new File([one], 'page.jpg'));
  return form;
};

describe('having a lease read', () => {
  it('needs no yes for receipts, and isn’t taken for one', async () => {
    const { read, reading } = await setUp();
    await read();
    expect(await reading()).toEqual({ isOn: null, left: 99, perMonth: 100 });
  });

  it('works after a no for receipts, too, because they asked for this one', async () => {
    const { call, read, reading } = await setUp();
    await call('set_receipt_reading', { isOn: false });
    await read();
    expect(await reading()).toEqual({ isOn: false, left: 99, perMonth: 100 });
  });

  it('counts with the receipts', async () => {
    const { read } = await setUp({ vars: TWO_A_MONTH });
    const codes = [await errorCode(read()), await errorCode(read()), await errorCode(read())];
    expect(codes).toEqual(['no error', 'no error', 'limit_reached']);
  });

  it.each([
    ['Claude can’t be reached', () => Promise.reject(new Error('Claude is not there')), 'unavailable'],
    ['it was too long', async () => ({ ...PAPER_LEASE_READ, problem: 'too_long' as const }), 'no error'],
  ])('doesn’t count when %s', async (_why, readLease, code) => {
    const { read, reading } = await setUp({ readLease });
    expect([await errorCode(read()), (await reading()).left]).toEqual([code, 100]);
  });

  it('isn’t there where nobody set it up', async () => {
    const { read, reading } = await setUp({ readLease: null });
    expect([await errorCode(read()), (await reading()).left]).toEqual(['unavailable', 100]);
  });

  it('gets the pages in their order', async () => {
    const readLease = vi.fn(async (_: SignedLease) => PAPER_LEASE_READ);
    const { sam } = await setUp();
    const ctx = { ...contextFor({ userId: sam.id, agentName: null, canWrite: true }), readLease };
    await readLeaseFor(ctx, await leasePagesIn(formOf(page(3), page(1), page(2))));
    const marks = readLease.mock.calls[0]?.[0].pages.map((bytes) => new Uint8Array(bytes).at(-1));
    expect(marks).toEqual([3, 1, 2]);
  });
});

describe('sending the pages of a lease', () => {
  it.each([
    ['nothing', formOf()],
    ['more pages than anybody reads', formOf(...Array.from({ length: 31 }, () => page()))],
    ['something that isn’t a picture', formOf(page(), PDF)],
  ])('refuses %s', async (_what, form) => {
    expect(await errorCode(leasePagesIn(form))).toBe('invalid_input');
  });

  it('needs somebody who is signed in', async () => {
    const response = await browser().fetch('/api/leases/read', { method: 'POST', body: formOf(page()) });
    expect(response.status).toBe(401);
  });

  it('stores nothing, not even when it fails', async () => {
    // #given
    const sam = await browser().signIn('lease-reader@example.com');
    const before = (await env.FILES.list()).objects.length;

    // #when
    const { status } = await sam.fetch('/api/leases/read', { method: 'POST', body: formOf(page()) });

    // #then
    const { count } = (await env.DB.prepare('SELECT count(*) AS count FROM files').first()) as {
      count: number;
    };
    expect([status, (await env.FILES.list()).objects.length, count]).toEqual([503, before, 0]);
  });
});
