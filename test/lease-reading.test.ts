import { env } from 'cloudflare:workers';
import { describe, expect, it, vi } from 'vitest';
import type { SignedLease } from '../src/server/lease-reader.ts';
import { JPEG, PDF } from './samples.ts';
import {
  addMember,
  asAgent,
  asPerson,
  createUser,
  errorCode,
  errorMessage,
  PAPER_LEASE_READ,
  sendFile,
  type TestUser,
} from './support.ts';

const TWO_A_MONTH = { RECEIPT_READS_PER_MONTH: '2' } as never;

async function addPage(user: TestUser, bytes = PDF, clusterId = user.clusterId): Promise<string> {
  const input = { clusterId, kind: 'document', name: 'Lease' };
  const { uploadUrl } = await asPerson(user)('create_upload', input);
  return (await sendFile(uploadUrl, bytes)).id;
}

async function setUp() {
  const sam = await createUser();
  const call = asPerson(sam);
  const left = async () => (await call('get_receipt_reading')).reading.left;
  return { sam, call, left };
}

describe('having a lease read', () => {
  it('says what the form needs', async () => {
    const { sam, call } = await setUp();
    expect(await call('read_lease', { fileIds: [await addPage(sam)] })).toEqual(PAPER_LEASE_READ);
  });

  it('needs no yes for receipts, and isn’t taken for one', async () => {
    const { sam, call } = await setUp();
    await call('read_lease', { fileIds: [await addPage(sam)] });
    expect(await call('get_receipt_reading')).toEqual({ reading: { isOn: null, left: 99, perMonth: 100 } });
  });

  it('works after a no for receipts, too, because they asked for this one', async () => {
    const { sam, call } = await setUp();
    await call('set_receipt_reading', { isOn: false });
    expect(await errorCode(call('read_lease', { fileIds: [await addPage(sam)] }))).toBe('no error');
  });

  it('leaves alone what somebody else added who wants nothing of theirs read', async () => {
    // #given
    const { sam, call } = await setUp();
    const bo = await createUser('Bo');
    await addMember(sam.clusterId, bo, 'manager');
    await asPerson(bo)('set_receipt_reading', { isOn: false });

    // #when
    const fileId = await addPage(bo, PDF, sam.clusterId);

    // #then
    expect(await errorCode(call('read_lease', { fileIds: [fileId] }))).toBe('forbidden');
  });

  it('counts with the receipts', async () => {
    // #given
    const { sam } = await setUp();
    const call = asPerson(sam, { vars: TWO_A_MONTH });
    const fileIds = [await addPage(sam)];

    // #when
    const codes = [];
    for (let i = 0; i < 3; i += 1) codes.push(await errorCode(call('read_lease', { fileIds })));

    // #then
    expect(codes).toEqual(['no error', 'no error', 'limit_reached']);
  });

  it('keeps photos of the pages in their order', async () => {
    // #given
    const { sam } = await setUp();
    const pages = [1, 2, 3].map((page) => new Uint8Array([...JPEG, page]));
    const fileIds: string[] = [];
    for (const page of pages) fileIds.push(await addPage(sam, page));
    const readLease = vi.fn(async (_: SignedLease) => PAPER_LEASE_READ);

    // #when
    await asPerson(sam, { tools: { readLease } })('read_lease', { fileIds: fileIds.toReversed() });

    // #then
    const sent = readLease.mock.calls[0]?.[0].pages.map(({ bytes }) => new Uint8Array(bytes).at(-1));
    expect(sent).toEqual([3, 2, 1]);
  });

  it('takes one PDF, or photos, and not both', async () => {
    const { sam, call } = await setUp();
    const fileIds = [await addPage(sam), await addPage(sam, JPEG)];
    expect(await errorMessage(call('read_lease', { fileIds }))).toBe('Add one PDF, or photos of the pages.');
  });

  it('doesn’t count when Claude can’t be reached', async () => {
    // #given
    const { sam, left } = await setUp();
    const readLease = () => Promise.reject(new Error('Claude is not there'));
    const fileIds = [await addPage(sam)];

    // #when
    const code = await errorCode(asPerson(sam, { tools: { readLease } })('read_lease', { fileIds }));

    // #then
    expect([code, await left()]).toEqual(['unavailable', 100]);
  });

  it('is only for people', async () => {
    const { sam } = await setUp();
    expect(await errorCode(asAgent(sam)('read_lease', { fileIds: [await addPage(sam)] }))).toBe('forbidden');
  });

  it('keeps nothing of what it found', async () => {
    const { sam, call } = await setUp();
    const fileId = await addPage(sam);
    await call('read_lease', { fileIds: [fileId] });
    const kept = await env.DB.prepare('SELECT read_json FROM files WHERE id = ?').bind(fileId).first();
    expect(kept).toEqual({ read_json: null });
  });

  it('isn’t there where nobody set it up', async () => {
    const { sam } = await setUp();
    const call = asPerson(sam, { tools: { readLease: null } });
    expect(await errorCode(call('read_lease', { fileIds: [await addPage(sam)] }))).toBe('unavailable');
  });
});
