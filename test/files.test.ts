import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { MAX_FILE_BYTES, sweepDeletedFiles } from '../src/server/files.ts';
import { HEIC, HTML, JPEG, MP4, PDF, PNG, photoFromCamera, SVG, WEBP } from './samples.ts';
import {
  asAgent,
  asPerson,
  createUser,
  errorCode,
  leaseInput,
  NOW,
  propertyInput,
  sendFile,
} from './support.ts';

const HOUR = 60 * 60 * 1000;

async function setUp() {
  const sam = await createUser();
  const call = asPerson(sam);
  const property = await call('create_property', propertyInput(sam.clusterId));
  const expense = await call('create_expense', {
    clusterId: sam.clusterId,
    propertyId: property.id,
    spentOn: '2026-06-15',
    amount: '45.10',
    category: 'repairs',
    vendor: 'Home Depot',
  });
  const upload = async (overrides: Record<string, unknown> = {}, bytes: Uint8Array<ArrayBuffer> = JPEG) => {
    const input = { clusterId: sam.clusterId, kind: 'receipt', name: 'receipt.jpg', ...overrides };
    const { uploadUrl } = await call('create_upload', input);
    return sendFile(uploadUrl, bytes);
  };
  const stored = async (id: string) => (await env.FILES.head(id)) !== null;
  return { sam, call, property, expense, upload, stored };
}

describe('uploading', () => {
  it('attaches a receipt to an expense', async () => {
    const { sam, call, expense, upload } = await setUp();
    const file = await upload({ expenseId: expense.id });
    expect(await call('list_files', { clusterId: sam.clusterId, expenseId: expense.id })).toMatchObject([
      {
        id: file.id,
        kind: 'receipt',
        name: 'receipt.jpg',
        contentType: 'image/jpeg',
        sizeBytes: JPEG.length,
      },
    ]);
    const { expenses } = await call('list_expenses', { clusterId: sam.clusterId });
    expect(expenses[0].fileCount).toBe(1);
  });

  it('keeps the exact bytes', async () => {
    const { upload } = await setUp();
    const { id } = await upload({}, PDF);
    const object = await env.FILES.get(id);
    expect(new Uint8Array((await object?.arrayBuffer()) ?? new ArrayBuffer())).toEqual(PDF);
  });

  it.each([
    ['JPEG', JPEG, 'image/jpeg'],
    ['PNG', PNG, 'image/png'],
    ['WebP', WEBP, 'image/webp'],
    ['HEIC', HEIC, 'image/heic'],
    ['PDF', PDF, 'application/pdf'],
  ])('recognizes %s from its contents', async (_label, bytes, contentType) => {
    const { upload } = await setUp();
    expect(await upload({ name: 'mislabeled.txt' }, bytes)).toMatchObject({ contentType });
  });

  it.each([
    ['a web page', HTML],
    ['an SVG', SVG],
    ['a video', MP4],
    ['nothing', new Uint8Array()],
  ])('refuses %s, whatever it is called', async (_label, bytes) => {
    const { upload } = await setUp();
    expect(await errorCode(upload({ name: 'receipt.jpg' }, bytes))).toBe('invalid_input');
  });

  it('refuses a file that is too large', async () => {
    const { upload } = await setUp();
    const large = new Uint8Array(MAX_FILE_BYTES + 1);
    large.set(JPEG);
    expect(await errorCode(upload({}, large))).toBe('invalid_input');
  });

  it('knows the day that a photo was taken', async () => {
    const { sam, call, upload } = await setUp();
    await upload({ kind: 'photo' }, photoFromCamera({ takenAt: '2019:03:02 14:05:09' }));
    await upload({ kind: 'photo' }, JPEG);
    const files = await call('list_files', { clusterId: sam.clusterId });
    expect(files.map(({ takenOn }: { takenOn: string | null }) => takenOn)).toEqual([null, '2019-03-02']);
  });

  it('works once per link', async () => {
    const { sam, call } = await setUp();
    const { uploadUrl } = await call('create_upload', {
      clusterId: sam.clusterId,
      kind: 'photo',
      name: 'a.jpg',
    });
    const storedBefore = (await env.FILES.list()).objects.length;
    const codes = await Promise.all([
      errorCode(sendFile(uploadUrl, JPEG)),
      errorCode(sendFile(uploadUrl, JPEG)),
    ]);
    expect(codes.sort()).toEqual(['conflict', 'no error']);
    expect(await call('list_files', { clusterId: sam.clusterId })).toHaveLength(1);
    expect((await env.FILES.list()).objects).toHaveLength(storedBefore + 1);
  });

  it('says that it was used, and not only that it is gone, so that a phone knows its receipt arrived', async () => {
    // #given
    const { sam, call } = await setUp();
    const { uploadUrl } = await call('create_upload', {
      clusterId: sam.clusterId,
      kind: 'receipt',
      name: 'a.jpg',
    });
    await sendFile(uploadUrl, JPEG);
    // #then
    expect(await errorCode(sendFile(uploadUrl, JPEG))).toBe('conflict');
    const later = new Date(NOW.getTime() + HOUR + 1);
    expect(await errorCode(sendFile(uploadUrl, JPEG, { now: later }))).toBe('conflict');
  });

  it('stops working after an hour', async () => {
    const { sam, call } = await setUp();
    const { uploadUrl } = await call('create_upload', {
      clusterId: sam.clusterId,
      kind: 'photo',
      name: 'a.jpg',
    });
    const later = new Date(NOW.getTime() + HOUR + 1);
    expect(await errorCode(sendFile(uploadUrl, JPEG, { now: later }))).toBe('not_found');
  });

  it('stops working when the person loses their role', async () => {
    const { sam, call } = await setUp();
    const { uploadUrl } = await call('create_upload', {
      clusterId: sam.clusterId,
      kind: 'photo',
      name: 'a.jpg',
    });
    await env.DB.prepare("UPDATE memberships SET role = 'viewer' WHERE user_id = ?").bind(sam.id).run();
    expect(await errorCode(sendFile(uploadUrl, JPEG))).toBe('not_found');
  });

  it('refuses a file once storage is full, and leaves nothing behind', async () => {
    const { sam, call, upload } = await setUp();
    await upload();
    const before = (await env.FILES.list()).objects.length;
    const { uploadUrl } = await call('create_upload', {
      clusterId: sam.clusterId,
      kind: 'photo',
      name: 'a.jpg',
    });
    const attempt = sendFile(uploadUrl, JPEG, { vars: { STORAGE_LIMIT_MB: '0' } as never });
    expect(await errorCode(attempt)).toBe('limit_reached');
    expect((await env.FILES.list()).objects).toHaveLength(before);
  });

  it('never says that a file arrived when the room ran out on its way', async () => {
    // #given
    const { sam, call, upload } = await setUp();
    await upload();
    const { uploadUrl } = await call('create_upload', {
      clusterId: sam.clusterId,
      kind: 'receipt',
      name: 'a.jpg',
    });
    const files = {
      put: async (...args: Parameters<R2Bucket['put']>) => {
        await env.DB.prepare('UPDATE files SET size_bytes = 5000000000 WHERE account_id = ?')
          .bind(sam.id)
          .run();
        return env.FILES.put(...args);
      },
      delete: (id: string) => env.FILES.delete(id),
    } as unknown as R2Bucket;
    // #when
    const attempt = sendFile(uploadUrl, JPEG, { tools: { files } });
    // #then
    expect(await errorCode(attempt)).toBe('limit_reached');
  });

  it('never says that a file arrived when the person lost their role on its way', async () => {
    // #given
    const { sam, call } = await setUp();
    const { uploadUrl } = await call('create_upload', {
      clusterId: sam.clusterId,
      kind: 'receipt',
      name: 'a.jpg',
    });
    const files = {
      put: async (...args: Parameters<R2Bucket['put']>) => {
        await env.DB.prepare("UPDATE memberships SET role = 'viewer' WHERE user_id = ?").bind(sam.id).run();
        return env.FILES.put(...args);
      },
      delete: (id: string) => env.FILES.delete(id),
    } as unknown as R2Bucket;
    // #when
    const attempt = sendFile(uploadUrl, JPEG, { tools: { files } });
    // #then
    expect(await errorCode(attempt)).toBe('not_found');
  });

  it("refuses to attach to another person's expense", async () => {
    const { expense } = await setUp();
    const other = await setUp();
    expect(await errorCode(other.upload({ expenseId: expense.id }))).toBe('not_found');
  });

  it('credits the agent that made the link', async () => {
    const { sam, call } = await setUp();
    const { uploadUrl } = await asAgent(sam)('create_upload', {
      clusterId: sam.clusterId,
      kind: 'receipt',
      name: 'r.jpg',
    });
    await sendFile(uploadUrl, JPEG);
    const [entry] = await call('list_activity', { clusterId: sam.clusterId });
    expect(entry).toMatchObject({ agent: 'Claude', summary: 'Add receipt r.jpg' });
  });
});

describe('listing', () => {
  it('says what each file belongs to', async () => {
    const { sam, call, property, expense, upload } = await setUp();
    await upload({ name: 'loose.jpg' });
    await upload({ name: 'front.jpg', kind: 'photo', propertyId: property.id });
    await upload({ name: 'pipe.jpg', expenseId: expense.id });
    const files = await call('list_files', { clusterId: sam.clusterId });
    expect(files.map((file: { name: string; belongsTo: string }) => [file.name, file.belongsTo])).toEqual([
      ['pipe.jpg', '$45.10, Home Depot, Repairs'],
      ['front.jpg', '100 Test Creek Dr, Round Rock'],
      ['loose.jpg', null],
    ]);
  });

  it('leaves the lease behind when it moves to another property', async () => {
    // #given
    const { sam, call, property, upload } = await setUp();
    const other = await call('create_property', propertyInput(sam.clusterId, { street: '7 Other St' }));
    const lease = await call('create_lease', leaseInput(property.id));
    const paper = await upload({ kind: 'document', leaseId: lease.id }, PDF);
    const photo = await upload({ kind: 'photo', leaseId: lease.id, moment: 'in', room: 'Kitchen' });

    // #when
    for (const { id: fileId } of [paper, photo]) {
      await call('update_file', { fileId, propertyId: other.id });
    }

    // #then
    const left = await call('list_files', { clusterId: sam.clusterId, leaseId: lease.id });
    const { condition } = await call('get_lease', { leaseId: lease.id });
    const moved = await call('list_files', { clusterId: sam.clusterId, propertyId: other.id });
    expect([left, condition.photos, moved.length]).toEqual([[], [], 2]);
  });

  it.each([
    ['an expense', (expenseId: string) => ({ expenseId })],
    ['no property', () => ({ propertyId: null })],
  ])('leaves the lease behind when it goes to %s, so that nothing takes both along', async (_where, to) => {
    // #given
    const { call, property, expense, upload } = await setUp();
    const lease = await call('create_lease', leaseInput(property.id));
    const photo = await upload({ kind: 'photo', leaseId: lease.id, moment: 'out', room: 'Kitchen' });

    // #when
    await call('update_file', { fileId: photo.id, ...to(expense.id) });

    // #then
    const { condition } = await call('get_lease', { leaseId: lease.id });
    expect(condition.photos).toEqual([]);
  });

  it('joins a lease, and its property along with it', async () => {
    // #given
    const { sam, call, property, upload } = await setUp();
    const lease = await call('create_lease', leaseInput(property.id));
    const paper = await upload({ kind: 'document' }, PDF);

    // #when
    await call('update_file', { fileId: paper.id, leaseId: lease.id });

    // #then
    const papers = await call('list_files', { clusterId: sam.clusterId, leaseId: lease.id });
    expect(papers).toMatchObject([{ id: paper.id, propertyId: property.id }]);
  });

  it('can’t join the lease of somebody else', async () => {
    const { call, upload } = await setUp();
    const other = await setUp();
    const theirs = await other.call('create_lease', leaseInput(other.property.id));
    const paper = await upload({ kind: 'document' }, PDF);
    expect(await errorCode(call('update_file', { fileId: paper.id, leaseId: theirs.id }))).toBe('not_found');
  });

  it('stays with the lease when it also shows a repair in the same house', async () => {
    // #given
    const { sam, call, property, upload } = await setUp();
    const lease = await call('create_lease', leaseInput(property.id));
    const repair = await call('create_repair', { propertyId: property.id, title: 'Loose tap' });
    const photo = await upload({ kind: 'photo', leaseId: lease.id, moment: 'in', room: 'Kitchen' });

    // #when
    await call('update_file', { fileId: photo.id, repairId: repair.id });

    // #then
    const { condition } = await call('get_lease', { leaseId: lease.id });
    const shown = await call('list_files', { clusterId: sam.clusterId, repairId: repair.id });
    expect([condition.photos, shown]).toMatchObject([[{ id: photo.id }], [{ id: photo.id }]]);
  });

  it('can list only the ones waiting to be filed', async () => {
    const { sam, call, property, expense, upload } = await setUp();
    await upload({ propertyId: property.id });
    await upload({ expenseId: expense.id });
    const loose = await upload();
    const files = await call('list_files', { clusterId: sam.clusterId, isUnfiled: true });
    expect(files).toMatchObject([{ id: loose.id }]);
  });
});

describe('deleting', () => {
  it('removes every file under a deleted property, and says how many', async () => {
    const { sam, call, property, expense, upload, stored } = await setUp();
    const receipt = await upload({ expenseId: expense.id });
    const photo = await upload({ propertyId: property.id, kind: 'photo' });
    const parked = await asAgent(sam)('delete_property', { propertyId: property.id });
    expect(parked.summary).toBe('Delete 100 Test Creek Dr, Round Rock, with 1 expense and 2 files');
    await call('delete_property', { propertyId: property.id });
    expect([await stored(receipt.id), await stored(photo.id)]).toEqual([false, false]);
  });

  it.each([1, 0])(
    'leaves %i receipts of an expense in the mailbox when only the expense was wrong',
    async (count) => {
      // #given
      const { sam, call, expense, upload } = await setUp();
      const { clusterId } = sam;
      for (let i = 0; i < count; i += 1) await upload({ expenseId: expense.id });

      // #when
      const outcome = await call('delete_expense', { expenseId: expense.id, keepsReceipts: true });

      // #then
      const waiting = await call('list_files', { clusterId, isUnfiled: true });
      const { expenses } = await call('list_expenses', { clusterId });
      expect([outcome.receiptsKept, waiting.length, expenses.length]).toEqual([count, count, 0]);
    },
  );

  it('finishes later if storage was unavailable', async () => {
    const { upload, stored } = await setUp();
    const { id } = await upload();
    await env.DB.prepare('DELETE FROM files WHERE id = ?').bind(id).run();
    expect(await stored(id)).toBe(true);
    await sweepDeletedFiles(env.DB, env.FILES);
    expect(await stored(id)).toBe(false);
  });
});
