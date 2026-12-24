import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import type { EmailMessage } from '../src/server/context.ts';
import { forgetUnconfirmed, sendDueReminders } from '../src/server/reminders.ts';
import { browser, ORIGIN, sentEmails, UNDELIVERABLE } from './browser.ts';
import { contextFor } from './support.ts';
import { CREEK_HOUSE, neighborsAt, seedCounty } from './taxes/homes.ts';

type Vars = Partial<Cloudflare.Env>;

const SOON: Vars = { PEOPLE: 'owner@example.com', OPENING_SOON: 'on' };
const OPEN: Vars = { PEOPLE: 'anyone', OPENING_SOON: '' };
const HOME = { county: 'williamson', account: 'R900000' };
const NEIGHBOR = { county: 'williamson', account: 'R900001' };
const APRIL = new Date('2027-04-02T15:00:00Z');

beforeEach(async () => {
  sentEmails.length = 0;
  await env.DB.prepare('DELETE FROM reminders').run();
  await seedCounty();
});

const tellMe = (email: string, asked: object = { home: HOME }, vars = SOON) =>
  browser(vars).postJson('/api/reminders', { email, ...asked });

const emailsTo = (email: string) => sentEmails.filter(({ to }) => to === email);

function linkIn(message: EmailMessage | undefined): string {
  const [, id] = /\/reminders\/([\w-]+)/.exec(message?.text ?? '') ?? [];
  if (!id) throw new Error('The email has no link to the list');
  return `/api/reminders/${id}`;
}

/** Signs up and clicks the link in the email. Gives back the link. */
async function joinList(email: string, asked?: object): Promise<string> {
  await tellMe(email, asked);
  const link = linkIn(emailsTo(email).at(-1));
  await browser(SOON).postJson(link, {});
  sentEmails.length = 0;
  return link;
}

async function newValuesComeOut(rate = 150): Promise<void> {
  const homes = [CREEK_HOUSE, ...neighborsAt([126, 128, rate, 132, 134], {}, CREEK_HOUSE)];
  await seedCounty({
    homes: homes.map((home) => ({ ...home, taxYear: 2027 })),
    roll: { taxYear: 2027, stage: 'preliminary', asOf: '2027-04-01' },
    loadedAt: APRIL,
  });
}

async function runHourly(vars = SOON, now = APRIL): Promise<EmailMessage[]> {
  const sent: EmailMessage[] = [];
  const { actor: _, ...base } = contextFor({ userId: '', agentName: null, canWrite: false }, now, vars);
  await sendDueReminders({ ...base, sendEmail: async (message) => void sent.push(message) });
  return sent;
}

const countReminders = async () =>
  (await env.DB.prepare('SELECT count(*) AS count FROM reminders').first<{ count: number }>())?.count;

describe('someone who reads the page in Chinese', () => {
  const askInChinese = (email: string) =>
    browser(SOON).fetch('/api/reminders', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, 'accept-language': 'zh' },
      body: JSON.stringify({ email, home: HOME }),
    });

  it('gets the first email in Chinese', async () => {
    // #when
    await askInChinese('li@example.com');
    // #then
    expect(emailsTo('li@example.com')[0]?.subject).toBe('点一下，我们就会写信给你');
  });

  it('gets the new values in Chinese, too', async () => {
    // #given
    await askInChinese('li@example.com');
    await browser(SOON).postJson(linkIn(emailsTo('li@example.com')[0]), {});
    await newValuesComeOut();
    // #when
    const [email] = await runHourly();
    // #then
    expect(email?.text).toContain('Williamson 县对 100 Test Creek Dr 的 2027 年估值是');
  });
});

describe('asking to be told in April', () => {
  it('first sends a link that proves the address is theirs', async () => {
    // #when
    const response = await tellMe('dana@example.com');
    // #then
    expect([response.status, emailsTo('dana@example.com').length]).toEqual([200, 1]);
  });

  it('names the home in the email', async () => {
    // #when
    await tellMe('dana@example.com');
    // #then
    expect(emailsTo('dana@example.com')[0]?.text).toContain('100 Test Creek Dr');
  });

  it('never tells the browser that asked what the link is', async () => {
    // #when
    const response = await tellMe('dana@example.com');
    // #then
    expect(await response.json()).toEqual({ ok: true });
  });

  it('shows what is on the list once they click', async () => {
    // #given
    await tellMe('dana@example.com');
    // #when
    const response = await browser(SOON).postJson(linkIn(emailsTo('dana@example.com')[0]), {});
    // #then
    expect(await response.json()).toEqual({ homes: ['100 Test Creek Dr'], wantsOpening: false });
  });

  it('puts a second home on the same list', async () => {
    // #given
    const link = await joinList('dana@example.com');
    // #when
    await tellMe('Dana@Example.com', { home: NEIGHBOR });
    // #then
    const list = await (await browser(SOON).postJson(link, {})).json<{ homes: string[] }>();
    expect(list.homes).toEqual(['100 Test Creek Dr', '110 Test Creek Dr']);
  });

  it('does not let anyone fill up a stranger’s mailbox', async () => {
    // #given
    await tellMe('dana@example.com');
    // #when
    const response = await tellMe('dana@example.com', { home: NEIGHBOR });
    // #then
    expect([response.status, emailsTo('dana@example.com').length]).toEqual([200, 1]);
  });

  it('stops for the day before the first emails use up the ones for signing in', async () => {
    // #given
    const now = new Date().toISOString();
    const rows = Array.from({ length: 30 }, (_, i) =>
      env.DB.prepare(
        'INSERT INTO reminders (id, email, wants_opening, created_at, emailed_at) VALUES (?, ?, 1, ?, ?)',
      ).bind(`many-${i}`, `many-${i}@example.com`, now, now),
    );
    await env.DB.batch(rows);
    // #when
    const response = await tellMe('dana@example.com');
    // #then
    expect([response.status, emailsTo('dana@example.com')]).toEqual([403, []]);
  });

  it('says so when the email could not be sent', async () => {
    expect((await tellMe(UNDELIVERABLE)).status).toBe(503);
  });

  it('sends again after an email that could not be sent', async () => {
    // #given
    await tellMe(UNDELIVERABLE);
    // #when
    const response = await tellMe(UNDELIVERABLE);
    // #then
    expect(response.status).toBe(503);
  });

  it.each([
    ['an address that is not one', 'dana', { home: HOME }],
    ['a home the county does not have', 'dana@example.com', { home: { ...HOME, account: 'R1' } }],
    ['nothing to be told about', 'dana@example.com', {}],
  ])('refuses %s', async (_case, email, asked) => {
    expect((await tellMe(email, asked)).status).toBe(400);
  });

  it.each<[string, Vars]>([
    ['a private install', { PEOPLE: 'owner@example.com', OPENING_SOON: '' }],
    ['the demo', { ...OPEN, DEMO: 'on' }],
  ])('is not there on %s', async (_case, vars) => {
    expect((await tellMe('dana@example.com', { home: HOME }, vars)).status).toBe(403);
  });

  it('is there on an install that anyone may join', async () => {
    expect((await tellMe('dana@example.com', { home: HOME }, OPEN)).status).toBe(200);
  });
});

describe('getting off the list', () => {
  it('takes one click and forgets the address', async () => {
    // #given
    const link = await joinList('dana@example.com');
    // #when
    await browser(SOON).fetch(link, { method: 'DELETE' });
    // #then
    expect(await countReminders()).toBe(0);
  });

  it('says so when a link has run out', async () => {
    expect((await browser(SOON).postJson('/api/reminders/nobody', {})).status).toBe(404);
  });

  it('happens by itself when nobody clicks the first email', async () => {
    // #given
    await tellMe('typo@example.com');
    await joinList('dana@example.com');
    // #when
    await forgetUnconfirmed(env.DB, new Date(Date.now() + 4 * 24 * 60 * 60 * 1000));
    // #then
    const { results } = await env.DB.prepare('SELECT email FROM reminders').all();
    expect(results).toEqual([{ email: 'dana@example.com' }]);
  });
});

describe('when the new values are out', () => {
  it('stays quiet until then', async () => {
    // #given
    await joinList('dana@example.com');
    // #when
    const sent = await runHourly();
    // #then
    expect(sent).toEqual([]);
  });

  it('says what the county wants now, and until when they can protest', async () => {
    // #given
    await joinList('dana@example.com');
    await newValuesComeOut(130);
    // #when
    const [message] = await runHourly();
    // #then
    expect(message).toMatchObject({
      to: 'dana@example.com',
      subject: '100 Test Creek Dr: $40,000 too high',
      text: expect.stringContaining('The last day is May 17.'),
    });
  });

  it('covers every home on the list in one email', async () => {
    // #given
    const link = await joinList('dana@example.com');
    await tellMe('dana@example.com', { home: NEIGHBOR });
    await browser(SOON).postJson(link, {});
    await newValuesComeOut();
    // #when
    const sent = await runHourly();
    // #then
    expect(sent.map(({ subject }) => subject)).toEqual(['New county values for your 2 homes']);
  });

  it('forgets the address after that', async () => {
    // #given
    await joinList('dana@example.com');
    await newValuesComeOut();
    // #when
    await runHourly();
    // #then
    expect(await countReminders()).toBe(0);
  });

  it('skips an address nobody confirmed', async () => {
    // #given
    await tellMe('dana@example.com');
    await newValuesComeOut();
    // #when
    const sent = await runHourly();
    // #then
    expect(sent).toEqual([]);
  });

  it('spreads a long list over the day, so that people can still sign in', async () => {
    // #given
    for (const name of ['a', 'b', 'c']) await joinList(`${name}@example.com`);
    await newValuesComeOut();
    // #when
    const counts = [(await runHourly()).length, (await runHourly()).length];
    // #then
    expect(counts).toEqual([2, 1]);
  });

  it('keeps the address for the next hour when an email fails, and lets others go first', async () => {
    // #given
    for (const name of ['a', 'b', 'c']) await joinList(`${name}@example.com`);
    await newValuesComeOut();
    const { actor: _, ...base } = contextFor({ userId: '', agentName: null, canWrite: false }, APRIL, SOON);
    const fail = async () => {
      throw new Error('No email service would take this');
    };
    await expect(sendDueReminders({ ...base, sendEmail: fail })).rejects.toThrow('reminders');
    // #when
    const sent = await runHourly(SOON, new Date(APRIL.getTime() + 60 * 60 * 1000));
    // #then
    expect([await countReminders(), sent[0]?.to]).toEqual([1, 'c@example.com']);
  });

  it('says so when the county no longer has the home under that number', async () => {
    // #given
    await joinList('dana@example.com');
    const others = neighborsAt([126, 128, 130], {}, CREEK_HOUSE).map((home) => ({ ...home, taxYear: 2027 }));
    await seedCounty({ homes: others, roll: { taxYear: 2027 } });
    // #when
    const [message] = await runHourly();
    // #then
    expect(message?.text).toContain('Williamson County lists this home differently now');
  });
});

describe('when ypuf opens', () => {
  const opening = { wantsOpening: true };

  it('waits until anyone may join', async () => {
    // #given
    await joinList('dana@example.com', opening);
    // #when
    const sent = await runHourly(SOON);
    // #then
    expect(sent).toEqual([]);
  });

  it('writes to the people who asked', async () => {
    // #given
    await joinList('dana@example.com', opening);
    await joinList('lee@example.com');
    // #when
    const sent = await runHourly(OPEN);
    // #then
    expect(sent.map(({ to, subject }) => [to, subject])).toEqual([['dana@example.com', 'ypuf is open']]);
  });

  it('still tells them about their home in April', async () => {
    // #given
    await joinList('dana@example.com', { ...opening, home: HOME });
    await runHourly(OPEN);
    await newValuesComeOut();
    // #when
    const sent = await runHourly(OPEN);
    // #then
    expect(sent.map(({ to }) => to)).toEqual(['dana@example.com']);
  });
});
