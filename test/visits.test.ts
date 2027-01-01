import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { forgetOldVisits } from '../src/server/visits.ts';
import { connectAgent } from './agent.ts';
import { browser } from './browser.ts';

const DAY = 24 * 60 * 60 * 1000;
const daysFromNow = (days: number) => new Date(Date.now() + days * DAY);

const signedIn = async (visitor: ReturnType<typeof browser>) =>
  (await visitor.op('get_account')).status === 200;

async function sessionsOf(email: string): Promise<number> {
  const row = await env.DB.prepare(
    'SELECT count(*) AS count FROM session JOIN "user" u ON u.id = session.userId WHERE u.email = ?',
  )
    .bind(email)
    .first<{ count: number }>();
  return row?.count ?? 0;
}

describe('forgetting old visits', () => {
  it('forgets a sign-in that has run out, with its network address', async () => {
    // #given
    const email = 'long-gone@example.com';
    await browser().signIn(email);

    // #when
    await forgetOldVisits(env.DB, daysFromNow(91));

    // #then
    expect(await sessionsOf(email)).toBe(0);
  });

  it('leaves a sign-in alone while it lasts', async () => {
    // #given
    const visitor = await browser().signIn('still-here@example.com');

    // #when
    await forgetOldVisits(env.DB, daysFromNow(2));

    // #then
    expect(await signedIn(visitor)).toBe(true);
  });

  it('keeps an AI connected after its person’s sign-in is forgotten', async () => {
    // #given
    const agent = await connectAgent(await browser().signIn('agent-owner@example.com'));

    // #when
    await forgetOldVisits(env.DB, daysFromNow(91));

    // #then
    expect((await agent.renew()).status).toBe(200);
  });

  it('forgets who asked too often a day later', async () => {
    // #given
    await browser().requestCode('counted@example.com');

    // #when
    await forgetOldVisits(env.DB, daysFromNow(2));

    // #then
    const row = await env.DB.prepare('SELECT count(*) AS count FROM rateLimit').first<{ count: number }>();
    expect(row?.count).toBe(0);
  });

  it('forgets a sign-in code nobody used', async () => {
    // #given
    await browser().requestCode('never-came@example.com');

    // #when
    await forgetOldVisits(env.DB, daysFromNow(1));

    // #then
    const row = await env.DB.prepare('SELECT count(*) AS count FROM verification').first<{ count: number }>();
    expect(row?.count).toBe(0);
  });
});
