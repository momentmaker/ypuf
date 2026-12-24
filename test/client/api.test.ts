import { afterEach, describe, expect, it, vi } from 'vitest';
import { auth, op } from '../../src/client/api.ts';

function answerWith(body: unknown, init: ResponseInit) {
  vi.stubGlobal('fetch', async () => Response.json(body, init));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('problems a person sees', () => {
  it('says how long to wait after too many tries', async () => {
    answerWith(
      { message: 'Too many requests. Please try again later.' },
      { status: 429, headers: { 'X-Retry-After': '42' } },
    );
    await expect(auth.sendCode('sam@example.com')).rejects.toThrow(
      'Too many tries. Wait 42 seconds, then try again.',
    );
  });

  it('says a minute when the wait is unknown', async () => {
    answerWith({}, { status: 429 });
    await expect(auth.sendCode('sam@example.com')).rejects.toThrow(
      'Too many tries. Wait a minute, then try again.',
    );
  });

  it('passes on our own message', async () => {
    answerWith({ error: { code: 'not_found', message: 'That bill isn’t here.' } }, { status: 404 });
    await expect(op('pay_bill')).rejects.toMatchObject({
      code: 'not_found',
      message: 'That bill isn’t here.',
    });
  });

  it('says when ypuf can’t be reached', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(op('get_account')).rejects.toMatchObject({ code: 'unreachable' });
  });
});
