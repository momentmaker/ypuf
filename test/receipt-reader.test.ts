import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import type { ContentType } from '../src/server/files.ts';
import { MAX_PDF_BYTES } from '../src/server/picture-reader.ts';
import { readReceipt } from '../src/server/receipt-reader.ts';
import { JPEG, PDF } from './samples.ts';

const TODAY = '2026-12-23';
const SHRUNK = new TextEncoder().encode('a smaller copy');

const PAINT = {
  is_receipt: true,
  vendor: 'Hill Country Paint',
  date: '2026-12-20',
  total: '86.42',
  bought: 'Paint and rollers',
  category: 'repairs',
  job_street: '100 Test Creek Dr',
  job_zip: '78664',
  unclear: [] as string[],
};

interface Setup {
  answer?: Record<string, unknown> | string;
  stopReason?: string;
  tokens?: number;
  status?: number;
  photoError?: number;
}

/** Claude and Cloudflare Images, as far as reading a receipt goes. Keeps what each one was sent. */
function setUp({
  answer = PAINT,
  stopReason = 'end_turn',
  tokens = 1000,
  status = 200,
  photoError,
}: Setup = {}) {
  const requests: { path: string; body: Anthropic.MessageCreateParamsNonStreaming }[] = [];
  const shapes: unknown[] = [];
  const claude = new Anthropic({
    apiKey: 'a test key',
    maxRetries: 0,
    fetch: async (url, init) => {
      const { pathname } = new URL(String(url));
      requests.push({ path: pathname, body: JSON.parse(String(init?.body)) });
      if (status !== 200) {
        return Response.json({ type: 'error', error: { type: 'x', message: 'No' } }, { status });
      }
      if (pathname.endsWith('/count_tokens')) return Response.json({ input_tokens: tokens });
      return Response.json({
        id: 'msg_1',
        type: 'message',
        role: 'assistant',
        model: 'claude-haiku-5-5',
        content: [{ type: 'text', text: typeof answer === 'string' ? answer : JSON.stringify(answer) }],
        stop_reason: stopReason,
        usage: { input_tokens: 10, output_tokens: 10 },
      });
    },
  });
  const handle = {
    transform: (shape: unknown) => {
      shapes.push(shape);
      return handle;
    },
    output: async (shape: unknown) => {
      if (photoError) throw Object.assign(new Error('No'), { code: photoError });
      shapes.push(shape);
      return { response: () => new Response(SHRUNK) };
    },
  };
  const images = { input: () => handle } as unknown as ImagesBinding;
  const read = (bytes: Uint8Array<ArrayBuffer> = JPEG, contentType: ContentType = 'image/jpeg') =>
    readReceipt(claude, images, { bytes: bytes.slice().buffer, contentType, today: TODAY });
  return { read, requests, shapes };
}

const sentFile = (body: Anthropic.MessageCreateParams | undefined) => {
  const content = body?.messages[0]?.content;
  return Array.isArray(content) ? content[0] : undefined;
};

describe('reading a receipt', () => {
  it('says what the form needs', async () => {
    expect(await setUp().read()).toEqual({
      problem: null,
      vendor: 'Hill Country Paint',
      spentOn: '2026-12-20',
      amount: '86.42',
      description: 'Paint and rollers',
      category: 'repairs',
      street: '100 Test Creek Dr',
      zip: '78664',
      unsure: [],
    });
  });

  it('sends a smaller copy of a photo, which leaves out where it was taken', async () => {
    // #given
    const { read, requests } = setUp();
    // #when
    await read();
    // #then
    expect(sentFile(requests[0]?.body)).toEqual({
      type: 'image',
      source: { type: 'base64', media_type: 'image/jpeg', data: btoa('a smaller copy') },
    });
  });

  it('never makes a photo bigger', async () => {
    const { read, shapes } = setUp();
    await read();
    expect(shapes[0]).toMatchObject({ fit: 'scale-down' });
  });

  it('sends a PDF as it is', async () => {
    const { read, requests } = setUp();
    await read(PDF, 'application/pdf');
    expect(sentFile(requests.at(-1)?.body)).toEqual({
      type: 'document',
      source: { type: 'base64', media_type: 'application/pdf', data: btoa('%PDF-1.7 lease') },
    });
  });

  it('says which of the form’s fields are a guess', async () => {
    const { read } = setUp({ answer: { ...PAINT, unclear: ['date', 'total'] } });
    expect((await read()).unsure).toEqual(['spentOn', 'amount']);
  });

  it('writes the total the way ypuf does', async () => {
    const { read } = setUp({ answer: { ...PAINT, total: '$1,086.4' } });
    expect((await read()).amount).toBe('1086.40');
  });

  it.each(['about 80', '0.00', '', '12345678901.00'])('leaves out a total like “%s”', async (total) => {
    const { read } = setUp({ answer: { ...PAINT, total } });
    expect((await read()).amount).toBeNull();
  });

  it.each(['12/20/2026', '2026-02-30', 'yesterday'])('leaves out a date like %s', async (date) => {
    const { read } = setUp({ answer: { ...PAINT, date } });
    expect((await read()).spentOn).toBeNull();
  });

  it('points out a date that hasn’t come yet', async () => {
    const { read } = setUp({ answer: { ...PAINT, date: '2027-12-20' } });
    expect((await read()).unsure).toEqual(['spentOn']);
  });

  it('keeps what a receipt says on one line of a sensible length', async () => {
    const { read } = setUp({ answer: { ...PAINT, vendor: `Hill\nCountry ${'x'.repeat(900)}` } });
    const { vendor } = await read();
    expect([vendor?.startsWith('Hill Country x'), vendor?.length]).toEqual([true, 200]);
  });
});

describe('what can’t be read', () => {
  it('is something other than a receipt', async () => {
    const { read } = setUp({ answer: { ...PAINT, is_receipt: false } });
    expect(await read()).toMatchObject({ problem: 'unreadable', vendor: null, amount: null });
  });

  it.each(['refusal', 'max_tokens'])('is an answer that ended with %s', async (stopReason) => {
    const { read } = setUp({ stopReason });
    expect(await read()).toMatchObject({ problem: 'unreadable' });
  });

  it('is an answer that breaks off', async () => {
    const { read } = setUp({ answer: '{"is_receipt": tr', stopReason: 'max_tokens' });
    expect(await read()).toMatchObject({ problem: 'unreadable' });
  });

  it('is a PDF that takes too much reading, and Claude isn’t asked', async () => {
    // #given
    const { read, requests } = setUp({ tokens: 60_001 });
    // #when
    const { problem } = await read(PDF, 'application/pdf');
    // #then
    expect([problem, requests.map(({ path }) => path)]).toEqual(['too_long', ['/v1/messages/count_tokens']]);
  });

  it('is a PDF that is too big to send', async () => {
    const { read, requests } = setUp();
    const { problem } = await read(new Uint8Array(MAX_PDF_BYTES + 1), 'application/pdf');
    expect([problem, requests]).toEqual(['too_long', []]);
  });

  it('is a photo that Cloudflare can’t open', async () => {
    const { read, requests } = setUp({ photoError: 9412 });
    expect([(await read()).problem, requests]).toEqual(['unreadable', []]);
  });

  it('is not a photo that met Cloudflare’s own limit, so it can be tried again', async () => {
    await expect(setUp({ photoError: 9422 }).read()).rejects.toMatchObject({ code: 9422 });
  });

  it('is not a PDF that met a 400, which can also mean that the money ran out', async () => {
    await expect(setUp({ status: 400 }).read(PDF, 'application/pdf')).rejects.toThrow(Anthropic.APIError);
  });

  it.each([401, 402, 429, 500, 529])(
    'is not a receipt that met a %s, so it can be tried again',
    async (status) => {
      const { read } = setUp({ status });
      await expect(read()).rejects.toThrow(Anthropic.APIError);
    },
  );
});
