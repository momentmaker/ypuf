import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import type { EmailMessage } from '../src/server/context.ts';
import { sendDueReports } from '../src/server/report-emails.ts';
import { t } from '../src/shared/translate.ts';
import { browser, ORIGIN, sentEmails as pageEmails } from './browser.ts';
import {
  asAgent,
  asPerson,
  contextFor,
  createUser,
  errorCode,
  propertyInput,
  sentEmails,
} from './support.ts';

const NOBODY = { userId: '', agentName: null, canWrite: false };

describe('the language of an account', () => {
  it('is unknown until somebody says', async () => {
    const call = asPerson(await createUser());
    expect(await call('get_account')).toMatchObject({ language: null });
  });

  it('stays the way it was set last', async () => {
    // #given
    const call = asPerson(await createUser());
    await call('set_language', { language: 'zh' });
    // #when
    await call('set_language', { language: 'en' });
    // #then
    expect(await call('get_account')).toMatchObject({ language: 'en' });
  });

  it('can be set by an AI, too', async () => {
    // #given
    const sam = await createUser();
    // #when
    await asAgent(sam)('set_language', { language: 'zh' });
    // #then
    expect(await asPerson(sam)('get_account')).toMatchObject({ language: 'zh' });
  });

  it('is only one that ypuf speaks', async () => {
    const call = asPerson(await createUser());
    expect(await errorCode(call('set_language', { language: 'xx' }))).toBe('invalid_input');
  });

  it('goes away with the account', async () => {
    // #given
    const sam = await createUser();
    await asPerson(sam)('set_language', { language: 'zh' });
    // #when
    await env.DB.prepare('DELETE FROM "user" WHERE id = ?').bind(sam.id).run();
    // #then
    const left = env.DB.prepare('SELECT language FROM account_languages WHERE user_id = ?').bind(sam.id);
    expect(await left.first()).toBeNull();
  });
});

describe('emails', () => {
  const lastTo = (email: string) => pageEmails.filter(({ to }) => to === email).at(-1);

  it('bring a sign-in code in the language of the page', async () => {
    // #when
    await browser().fetch('/api/auth/email-otp/send-verification-otp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, 'accept-language': 'zh' },
      body: JSON.stringify({ email: 'li@example.com', type: 'sign-in' }),
    });
    // #then
    expect(lastTo('li@example.com')?.subject).toMatch(/^你的 ypuf 验证码是 \d{6}$/);
  });

  it('bring the Monday report in the language of the account', async () => {
    // #given
    const sam = await createUser();
    const call = asPerson(sam);
    const { id: propertyId } = await call('create_property', propertyInput(sam.clusterId));
    await call('create_repair', { propertyId, title: 'Sink', urgency: 'urgent' });
    await call('set_language', { language: 'zh' });
    await call('set_report_email', { isOn: true });
    // #when
    const sent: EmailMessage[] = [];
    const { actor: _, ...base } = contextFor(NOBODY, new Date('2026-12-28T13:17:00Z'));
    await sendDueReports({ ...base, sendEmail: async (message) => void sent.push(message) });
    // #then
    expect(sent.find(({ to }) => to === sam.email)?.subject).toBe('你的这一周：还有 1 件事没办完');
  });

  it('invite somebody in the language that they read, or else the one of who invites them', async () => {
    // #given
    const [sam, pat] = [await createUser('Sam'), await createUser('Pat')];
    await asPerson(sam)('set_language', { language: 'zh' });
    await asPerson(pat)('set_language', { language: 'en' });
    const invite = (email: string) =>
      asPerson(sam)('invite_member', { clusterId: sam.clusterId, email, role: 'viewer' });
    // #when
    await invite(pat.email);
    await invite('new-here@example.com');
    // #then
    const subjectTo = (email: string) => sentEmails.find(({ to }) => to === email)?.subject;
    expect([subjectTo(pat.email), subjectTo('new-here@example.com')]).toEqual([
      'Sam invited you to My rentals on ypuf',
      'Sam 邀请你加入 ypuf 上的“My rentals”',
    ]);
  });

  it('leave no other language behind', async () => {
    // #given
    const sam = await createUser();
    await asPerson(sam)('set_language', { language: 'zh' });
    // #when
    await asPerson(sam)('invite_member', {
      clusterId: sam.clusterId,
      email: 'x@example.com',
      role: 'viewer',
    });
    // #then
    expect(t`Save`).toBe('Save');
  });
});
