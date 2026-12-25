import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import type { Receipt } from '../src/server/receipt-reader.ts';
import type { ReceiptRead } from '../src/shared/receipt-reading.ts';
import { JPEG } from './samples.ts';
import {
  addMember,
  asAgent,
  asPerson,
  createUser,
  errorCode,
  errorMessage,
  PAINT_READ,
  sendFile,
  type TestUser,
} from './support.ts';

const NEXT_MONTH = new Date('2027-01-02T18:00:00.000Z');
const TWO_A_MONTH = { RECEIPT_READS_PER_MONTH: '2' } as never;

async function addReceipt(user: TestUser, kind = 'receipt'): Promise<string> {
  const { clusterId } = user;
  const { uploadUrl } = await asPerson(user)('create_upload', { clusterId, kind, name: 'IMG_1.jpg' });
  return (await sendFile(uploadUrl, JPEG)).id;
}

async function setUp({ isOn = true } = {}) {
  const sam = await createUser();
  const call = asPerson(sam);
  if (isOn) await call('set_receipt_reading', { isOn });
  const fileId = await addReceipt(sam);
  const listed = async (): Promise<ReceiptRead | null> => {
    const files = await call('list_files', { clusterId: sam.clusterId, limit: 500 });
    return files.find((file: { id: string }) => file.id === fileId).read;
  };
  return { sam, call, fileId, listed };
}

/** Reads nothing, the way it goes when Claude can't be reached. */
const outage = async (): Promise<never> => {
  throw new Error('Claude is not there');
};

describe('receipt reading', () => {
  it('is off until the person answers', async () => {
    const { call } = await setUp({ isOn: false });
    expect(await call('get_receipt_reading')).toEqual({ reading: { isOn: null, left: 100, perMonth: 100 } });
  });

  it('remembers a no, so that it isn’t offered again', async () => {
    const { call } = await setUp({ isOn: false });
    await call('set_receipt_reading', { isOn: false });
    expect((await call('get_receipt_reading')).reading.isOn).toBe(false);
  });

  it('isn’t offered where nobody set it up', async () => {
    const { sam } = await setUp();
    const call = asPerson(sam, { tools: { readReceipt: null } });
    expect(await call('get_receipt_reading')).toEqual({ reading: null });
  });

  it('is not for agents, which can read a receipt themselves', async () => {
    const { sam, fileId } = await setUp();
    expect(await errorCode(asAgent(sam)('read_receipt', { fileId }))).toBe('forbidden');
  });
});

describe('having a receipt read', () => {
  it('keeps what it says with the file, so that it is only sent once', async () => {
    const { call, fileId, listed } = await setUp();
    await call('read_receipt', { fileId });
    expect(await listed()).toEqual(PAINT_READ);
  });

  it('sends the file and nothing about the person', async () => {
    // #given
    const { sam, fileId } = await setUp();
    const sent: Receipt[] = [];
    const readReceipt = async (receipt: Receipt) => {
      sent.push(receipt);
      return PAINT_READ;
    };
    // #when
    await asPerson(sam, { tools: { readReceipt } })('read_receipt', { fileId });
    // #then
    expect(sent.map(({ bytes, ...rest }) => ({ ...rest, bytes: new Uint8Array(bytes) }))).toEqual([
      { contentType: 'image/jpeg', today: '2026-12-23', bytes: new Uint8Array(JPEG) },
    ]);
  });

  it('doesn’t send it again', async () => {
    // #given
    const { sam, call, fileId } = await setUp();
    await call('read_receipt', { fileId });
    // #when
    const again = await asPerson(sam, { tools: { readReceipt: outage } })('read_receipt', { fileId });
    // #then
    expect([again, (await call('get_receipt_reading')).reading.left]).toEqual([PAINT_READ, 99]);
  });

  describe('that somebody else added', () => {
    const share = async (answer: boolean | null) => {
      const { sam } = await setUp();
      const bo = await createUser('Bo');
      await addMember(sam.clusterId, bo, 'manager');
      if (answer !== null) await asPerson(bo)('set_receipt_reading', { isOn: answer });
      const fileId = await addReceipt({ ...bo, clusterId: sam.clusterId });
      return errorCode(asPerson(sam)('read_receipt', { fileId }));
    };

    it('isn’t sent when they said no', async () => {
      expect(await share(false)).toBe('forbidden');
    });

    it.each([true, null])('is sent when their answer is %s', async (answer) => {
      expect(await share(answer)).toBe('no error');
    });
  });

  it('adds no expense', async () => {
    const { sam, call, fileId } = await setUp();
    await call('read_receipt', { fileId });
    expect((await call('list_expenses', { clusterId: sam.clusterId })).expenses).toEqual([]);
  });

  it.each([null, false])('sends nothing when the answer was %s', async (answer) => {
    // #given
    const { sam, call, fileId } = await setUp({ isOn: false });
    if (answer !== null) await call('set_receipt_reading', { isOn: answer });
    let sent = 0;
    const readReceipt = async () => {
      sent += 1;
      return PAINT_READ;
    };
    // #when
    const code = await errorCode(asPerson(sam, { tools: { readReceipt } })('read_receipt', { fileId }));
    // #then
    expect([code, sent]).toEqual(['forbidden', 0]);
  });

  it('only sends receipts, never a photo of somebody’s home', async () => {
    const { sam, call } = await setUp();
    const fileId = await addReceipt(sam, 'photo');
    expect(await errorCode(call('read_receipt', { fileId }))).toBe('invalid_input');
  });

  it('says it can’t be reached when it can’t', async () => {
    const { sam, fileId } = await setUp();
    const attempt = asPerson(sam, { tools: { readReceipt: outage } })('read_receipt', { fileId });
    expect(await errorCode(attempt)).toBe('unavailable');
  });
});

describe('the monthly limit', () => {
  const left = async (sam: TestUser, options: Parameters<typeof asPerson>[1]) =>
    (await asPerson(sam, options)('get_receipt_reading')).reading.left;

  it('counts down', async () => {
    const { sam, call, fileId } = await setUp();
    await call('read_receipt', { fileId });
    expect(await left(sam, {})).toBe(99);
  });

  it('holds when many are read at once', async () => {
    const { sam, fileId } = await setUp();
    const call = asPerson(sam, { vars: TWO_A_MONTH });
    const files = [fileId, ...(await Promise.all([1, 2, 3].map(() => addReceipt(sam))))];
    const codes = await Promise.all(files.map((one) => errorCode(call('read_receipt', { fileId: one }))));
    expect(codes.filter((code) => code === 'limit_reached')).toHaveLength(2);
  });

  it('says when they start over', async () => {
    const { sam, fileId } = await setUp();
    const call = asPerson(sam, { vars: { RECEIPT_READS_PER_MONTH: '0' } as never });
    expect(await errorMessage(call('read_receipt', { fileId }))).toBe(
      'ypuf has read all the receipts it can for you this month. It goes on next month.',
    );
  });

  it('starts over the next month', async () => {
    const { sam, fileId } = await setUp();
    await asPerson(sam, { vars: TWO_A_MONTH })('read_receipt', { fileId });
    expect(await left(sam, { vars: TWO_A_MONTH, now: NEXT_MONTH })).toBe(2);
  });

  it('does not start over by turning it off and on', async () => {
    const { sam, call, fileId } = await setUp();
    await call('read_receipt', { fileId });
    await call('set_receipt_reading', { isOn: false });
    await call('set_receipt_reading', { isOn: true });
    expect(await left(sam, {})).toBe(99);
  });

  it.each([
    ['Claude can’t be reached', outage],
    ['a PDF is too long to send', async () => ({ ...PAINT_READ, problem: 'too_long' as const })],
  ])('isn’t used up when %s', async (_, readReceipt) => {
    const { sam, fileId } = await setUp();
    await asPerson(sam, { tools: { readReceipt } })('read_receipt', { fileId }).catch(() => {});
    expect(await left(sam, {})).toBe(100);
  });

  it('can be lifted', async () => {
    const { sam } = await setUp();
    const vars = { RECEIPT_READS_PER_MONTH: 'unlimited' } as never;
    expect((await asPerson(sam, { vars })('get_receipt_reading')).reading).toEqual({
      isOn: true,
      left: null,
      perMonth: null,
    });
  });
});

it('forgets the answer along with the account', async () => {
  const { sam, call } = await setUp();
  await call('delete_account');
  const row = await env.DB.prepare('SELECT * FROM receipt_reading WHERE user_id = ?').bind(sam.id).first();
  expect(row).toBeNull();
});
