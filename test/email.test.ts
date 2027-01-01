import { describe, expect, it, vi } from 'vitest';
import type { EmailMessage } from '../src/server/context.ts';
import { emailSender, signInEmail } from '../src/server/email.ts';

const message: EmailMessage = {
  to: 'sam@example.com',
  subject: 'Hello',
  text: 'Hi Sam',
  html: '<p>Hi Sam</p>',
};

function senderWith({ resendKey = 'key', resend }: { resendKey?: string; resend: () => Promise<Response> }) {
  const request = vi.fn((_url: string, _init: RequestInit) => resend());
  const backup = vi.fn(async (_message: EmailMessage) => {});
  const send = emailSender({ resendKey, from: 'hello@ypuf.example', request, backup });
  return { send, request, backup };
}

describe('sending email', () => {
  it('goes through Resend', async () => {
    const { send, request, backup } = senderWith({ resend: async () => Response.json({ id: '1' }) });
    await send(message);
    const [url, init] = request.mock.calls[0] ?? [];
    expect(url).toBe('https://api.resend.com/emails');
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer key');
    expect(JSON.parse(String(init?.body))).toEqual({ ...message, from: 'ypuf <hello@ypuf.example>' });
    expect(backup).not.toHaveBeenCalled();
  });

  it('carries the name and address of whoever is writing', async () => {
    const { send, request } = senderWith({ resend: async () => Response.json({ id: '1' }) });
    await send({ ...message, fromName: 'Sam "Boss" <x@y.z>\r\nBcc: all', replyTo: 'sam@example.com' });
    expect(JSON.parse(String(request.mock.calls[0]?.[1].body))).toEqual({
      ...message,
      from: 'Sam Boss xy.zBcc all <hello@ypuf.example>',
      reply_to: 'sam@example.com',
    });
  });

  it.each([
    [
      'the free emails for the day are used up',
      async () => Response.json({ name: 'daily_quota_exceeded' }, { status: 429 }),
    ],
    ['Resend is down', async () => new Response('Bad gateway', { status: 502 })],
    ['Resend cannot be reached', async () => Promise.reject(new TypeError('fetch failed'))],
  ])('switches to the backup when %s', async (_, resend) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { send, backup } = senderWith({ resend });
    await send(message);
    expect(backup).toHaveBeenCalledExactlyOnceWith(message);
  });

  it('never logs who the email was for', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { send } = senderWith({
      resend: async () =>
        Response.json({ name: 'daily_quota_exceeded', message: message.to }, { status: 429 }),
    });
    await send(message);
    expect(JSON.stringify(warn.mock.calls)).toContain('daily_quota_exceeded');
    expect(JSON.stringify(warn.mock.calls)).not.toContain(message.to);
  });

  it('uses only the backup when there is no Resend key', async () => {
    const { send, request, backup } = senderWith({ resendKey: '', resend: async () => Response.json({}) });
    await send(message);
    expect(request).not.toHaveBeenCalled();
    expect(backup).toHaveBeenCalledOnce();
  });

  it('fails when the backup fails too, so nobody waits for an email that is not coming', async () => {
    const request = async () => new Response('', { status: 500 });
    const backup = async () => Promise.reject(new Error('backup is down'));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(emailSender({ resendKey: 'key', from: 'a@b.c', request, backup })(message)).rejects.toThrow(
      'backup is down',
    );
  });
});

describe('the sign-in email', () => {
  const email = signInEmail('https://ypuf.com', 'sam+rentals@example.com', '123456');

  it('has a link that signs in with one tap, and the code for another device', () => {
    const link = 'https://ypuf.com/sign-in#email=sam%2Brentals%40example.com&code=123456';
    expect(email.text).toContain(link);
    expect(email.html).toContain(`href="${link.replace('&', '&amp;')}"`);
    expect(email.subject).toBe('Your ypuf code is 123456');
  });

  it('has only the code for the home-screen icon, because a link would open the browser and use the code up', () => {
    const { subject, text, html } = signInEmail('https://ypuf.com', 'sam@example.com', '123456', {
      hasLink: false,
    });
    expect(subject).toBe('Your ypuf code is 123456');
    for (const body of [text, html]) {
      expect(body).toContain('123456');
      expect(body).not.toContain('https://ypuf.com');
    }
  });

  it('cannot be used to send markup to someone', () => {
    const { html } = signInEmail('https://ypuf.com', '"<b>x</b>"@example.com', '123456');
    expect(html).not.toContain('<b>');
  });
});
