import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import madeUpHomes from '../scripts/counties/made-up.example.json';
import { type MadeUpHome, madeUpSql } from '../scripts/counties/made-up.ts';
import type { DemoBase } from '../src/server/demo/account.ts';
import { removeOldGuests } from '../src/server/demo/guests.ts';
import { OLD_LEASE_READ } from '../src/server/demo/old-lease.ts';
import { refreshSample } from '../src/server/demo/sample.ts';
import { openStage } from '../src/server/demo/stage.ts';
import { firstDayOfBooks } from '../src/server/demo/year.ts';
import { CLUSTER_TABLES } from '../src/server/export.ts';
import { sweepDeletedFiles } from '../src/server/files.ts';
import { DEMO_ASK_IDS, type DemoAnswer, type DemoAskId } from '../src/shared/demo.ts';
import type { Home } from '../src/shared/home.ts';
import { inEnglish } from '../src/shared/own-papers.ts';
import type { ProofRoom } from '../src/shared/proof.ts';
import type { Lease } from '../src/shared/records.ts';
import type { WeekReport } from '../src/shared/report.ts';
import type { TaxOverview } from '../src/shared/taxes.ts';
import { connectAgent } from './agent.ts';
import { browser, sentEmails } from './browser.ts';
import { JPEG, pictureOf } from './samples.ts';
import { contextFor, createUser, NOW, PAINT_READ } from './support.ts';

const DEMO = { DEMO: 'on' } as const;
const nobody = { userId: '', agentName: null, canWrite: false };

function demoAt(now: Date): DemoBase {
  const { actor: _, ...base } = contextFor(nobody, now, DEMO);
  return { ...base, readPicture: pictureOf };
}

async function visit() {
  const visitor = browser(DEMO);
  const response = await visitor.postJson('/api/demo', {});
  return { visitor, response };
}

async function clusterOf(visitor: Awaited<ReturnType<typeof visit>>['visitor']): Promise<string> {
  const { body } = await visitor.op('get_account');
  return body.clusters[0].id;
}

async function rowCounts(clusterId: string) {
  const counts = await env.DB.batch<{ count: number }>(
    CLUSTER_TABLES.map((table) =>
      env.DB.prepare(`SELECT count(*) AS count FROM ${table} WHERE cluster_id = ?`).bind(clusterId),
    ),
  );
  return Object.fromEntries(CLUSTER_TABLES.map((table, i) => [table, counts[i]?.results[0]?.count]));
}

async function newestSample(): Promise<{ userId: string; clusterId: string }> {
  const row = await env.DB.prepare(
    `SELECT d.user_id AS userId, m.cluster_id AS clusterId FROM demo_accounts d JOIN memberships m USING (user_id)
     WHERE d.kind = 'sample' AND d.is_ready = 1 ORDER BY d.created_at DESC LIMIT 1`,
  ).first<{ userId: string; clusterId: string }>();
  if (!row) throw new Error('There is no sample');
  return row;
}

async function loadMadeUpHomes(): Promise<void> {
  const homes = madeUpHomes.homes as MadeUpHome[];
  for (const statement of madeUpSql(madeUpHomes.taxYear, homes, new Date()).split(/;\n?/).filter(Boolean)) {
    await env.COUNTIES?.prepare(statement).run();
  }
}

beforeAll(() => Promise.all([refreshSample(demoAt(new Date())), loadMadeUpHomes()]), 60_000);

describe('a regular install', () => {
  it('has no demo', async () => {
    expect((await browser().postJson('/api/demo', {})).status).toBe(404);
  });

  it('says so to strangers', async () => {
    const site = await (await browser().fetch('/api/site')).json();
    expect(site).toEqual({
      isDemo: false,
      isOpen: true,
      isOpeningSoon: false,
      contactEmail: 'more@example.com',
      sourceUrl: null,
      runBy: null,
      lawOf: null,
      readsReceipts: false,
      looksUpRents: false,
    });
  });

  it('says whether receipts go to Claude, for the privacy policy', async () => {
    const site = await (await browser({ ANTHROPIC_API_KEY: 'a test key' }).fetch('/api/site')).json();
    expect(site).toMatchObject({ readsReceipts: true });
  });

  it('says whether addresses go to RentCast, too', async () => {
    const site = await (await browser({ RENTCAST_API_KEY: 'a test key' }).fetch('/api/site')).json();
    expect(site).toMatchObject({ looksUpRents: true });
  });

  it('never spends the owner’s money in a demo, even when it has the keys', async () => {
    const keys = { ANTHROPIC_API_KEY: 'a test key', RENTCAST_API_KEY: 'a test key' };
    const site = await (await browser({ ...DEMO, ...keys }).fetch('/api/site')).json();
    expect(site).toMatchObject({ readsReceipts: false, looksUpRents: false });
  });

  it('says where its code is, once its owner has put it somewhere', async () => {
    const sourceUrl = 'https://code.example.com/ypuf';
    const site = await (await browser({ SOURCE_URL: sourceUrl as never }).fetch('/api/site')).json();
    expect(site).toMatchObject({ sourceUrl });
  });

  it('says who runs it, for the privacy policy and the terms', async () => {
    const vars = { RUN_BY: 'Rivera Rentals LLC', LAW_OF: 'Texas' } as never;
    const site = await (await browser(vars).fetch('/api/site')).json();
    expect(site).toMatchObject({ runBy: 'Rivera Rentals LLC', lawOf: 'Texas' });
  });

  it('lets nobody in without an email address', async () => {
    expect((await browser().postJson('/api/auth/sign-in/anonymous', {})).status).toBe(404);
  });
});

it('makes its sample even where no receipt may be read', async () => {
  // #given
  const { id: userId, clusterId } = await createUser();
  const base = demoAt(new Date());
  const settings = { ...base.settings, receiptReadsPerMonth: 0 };
  const stage = openStage({ ...base, settings }, { userId, clusterId });
  const fileId = await stage.addPicture('receipt-paint.jpg', 'receipt', 'Paint store', {});
  // #when
  await stage.haveRead(fileId, PAINT_READ);
  // #then
  expect(await stage.landlord()('list_files', { clusterId })).toMatchObject([{ read: PAINT_READ }]);
});

describe('a visitor', () => {
  it('is told it’s a demo before opening it', async () => {
    const site = await (await browser(DEMO).fetch('/api/site')).json();
    expect(site).toMatchObject({ isDemo: true });
  });

  it('is let in with one request, and finds rentals that need something', async () => {
    // #given
    const { visitor, response } = await visit();
    // #when
    const home: Home = (await visitor.op('get_home')).body;
    // #then
    expect(response.status).toBe(200);
    expect(home.homes.map(({ nickname, needs }) => [nickname, needs.length > 0])).toEqual(
      expect.arrayContaining([
        ['Fourth Street', true],
        ['Oakline house', true],
        ['Cedar townhouse', true],
      ]),
    );
  });

  it('has room to add a rental of their own', async () => {
    const { visitor } = await visit();
    const { body } = await visitor.op('get_account');
    expect(body.propertyLimit - body.propertiesUsed).toBe(3);
  });

  it('gets a copy of everything in the sample', async () => {
    const { visitor } = await visit();
    const sample = await newestSample();
    expect(await rowCounts(await clusterOf(visitor))).toEqual(await rowCounts(sample.clusterId));
  });

  it('finds photos of Tom’s rooms from the days that Tom moved in and out', async () => {
    // #given
    const { visitor } = await visit();
    const { body: leases } = await visitor.op('list_leases', { clusterId: await clusterOf(visitor) });
    const tom = leases.find(({ tenants }: Lease) => tenants[0]?.name === 'Tom Okafor');
    // #when
    const { body } = await visitor.op('get_proof', { leaseId: tom.id });
    // #then
    const wordsOn = (moment: 'in' | 'out') =>
      new Set(body.proof.rooms.flatMap((room: ProofRoom) => room[moment].photos.map(({ words }) => words)));
    expect({ in: wordsOn('in'), out: wordsOn('out') }).toEqual({
      in: new Set([`Taken ${inEnglish(tom.startsOn)}`]),
      out: new Set([`Taken ${inEnglish(tom.movedOutOn)}`]),
    });
  });

  it('finds the form for a receipt already filled in, and no offer to send others anywhere', async () => {
    // #given
    const { visitor } = await visit();
    const clusterId = await clusterOf(visitor);
    // #when
    const { body: files } = await visitor.op('list_files', { clusterId, kind: 'receipt', isUnfiled: true });
    const { body: answer } = await visitor.op('get_receipt_reading');
    // #then
    expect(files).toMatchObject([{ read: { vendor: 'Hill Country Paint', amount: '86.42' } }]);
    expect(answer).toEqual({ reading: null });
  });

  it('has a made-up lease read, and sends it nowhere', async () => {
    // #given
    const { visitor } = await visit();
    const body = new FormData();
    body.append('page', new File([JPEG], 'page.jpg'));

    // #when
    const read = await (await visitor.fetch('/api/leases/read', { method: 'POST', body })).json();

    // #then
    expect(read).toEqual(OLD_LEASE_READ);
  });

  it('has nothing that points back to the sample', async () => {
    // #given
    const { visitor } = await visit();
    const clusterId = await clusterOf(visitor);
    const sample = await newestSample();
    const idsIn = async (cluster: string) => {
      const tables = await env.DB.batch<Record<string, unknown>>(
        CLUSTER_TABLES.map((table) =>
          env.DB.prepare(`SELECT * FROM ${table} WHERE cluster_id = ?`).bind(cluster),
        ),
      );
      const text = JSON.stringify(tables.map(({ results }) => results));
      return new Set(text.match(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g));
    };
    // #when
    const [mine, theirs] = await Promise.all([idsIn(clusterId), idsIn(sample.clusterId)]);
    // #then
    expect([...mine].filter((id) => theirs.has(id))).toEqual([]);
  });

  it('sees which rentals the county values too high', async () => {
    // #given
    const { visitor } = await visit();
    // #when
    const { body } = await visitor.op('list_tax_cases', { clusterId: await clusterOf(visitor) });
    // #then
    const verdicts = (body as TaxOverview).properties.map((taxes) => [taxes.nickname, taxes.case?.verdict]);
    expect(Object.fromEntries(verdicts)).toEqual({
      'Oakline house': 'protest',
      'Fourth Street': 'protest',
      'Cedar townhouse': 'fair',
    });
  });

  it('can open the photos', async () => {
    const { visitor } = await visit();
    const { body: files } = await visitor.op('list_files', { clusterId: await clusterOf(visitor) });
    const statuses = await Promise.all(
      files.map(async ({ id }: { id: string }) => (await visitor.fetch(`/api/files/${id}`)).status),
    );
    expect(new Set(statuses)).toEqual(new Set([200]));
  });

  it('can say yes to what the AI asks, and no email goes out', async () => {
    // #given
    const { visitor } = await visit();
    const home: Home = (await visitor.op('get_home')).body;
    const request = home.homes.flatMap(({ needs }) => needs).find(({ kind }) => kind === 'request');
    const before = sentEmails.length;
    // #when
    const { body } = await visitor.op('decide_approval', { approvalId: request?.id, approve: true });
    // #then
    expect(body).toMatchObject({ status: 'approved' });
    expect(sentEmails.length).toBe(before);
  });

  it('finds out whether a quote is fair', async () => {
    const { visitor } = await visit();
    const { body } = await visitor.op('look_up_price', {
      job: 'water_heater_new',
      zip: '78626',
      quote: '1780.00',
    });
    expect(body).toMatchObject({ range: { low: '1650.00', high: '1850.00' }, verdict: 'fair' });
  });

  it('can connect their own AI', async () => {
    const { visitor } = await visit();
    const agent = await connectAgent(visitor);
    const { data } = await agent.call('get_account');
    expect(data.clusters).toMatchObject([{ name: 'Rivera rentals', role: 'admin' }]);
  });

  it('can start from their own AI, before they open the demo', async () => {
    // #given
    const visitor = browser(DEMO);
    const openDemo = async (agentRequest: string): Promise<string> => {
      const response = await visitor.postJson('/api/demo', { oauth_query: agentRequest });
      return (await response.json<{ url: string }>()).url;
    };
    // #when
    const agent = await connectAgent(visitor, { signIn: openDemo });
    // #then
    const { data } = await agent.call('get_account');
    expect(data.clusters).toMatchObject([{ name: 'Rivera rentals' }]);
  });

  it('can’t open the demo over and over from one place', async () => {
    // #given
    const { visitor } = await visit();
    await env.DB.prepare(
      `UPDATE "rateLimit" SET count = 40 WHERE "key" LIKE '%/sign-in/anonymous' AND count = 1`,
    ).run();
    // #when
    const response = await visitor.postJson('/api/demo', {});
    // #then
    expect(await response.json()).toMatchObject({ error: { code: 'limit_reached' } });
  });

  it('is told that nobody signs in here', async () => {
    const response = await browser(DEMO).requestCode('someone@example.com');
    expect(response.status).toBe(403);
  });

  it('can’t send a backup anywhere', async () => {
    const { visitor } = await visit();
    const { status } = await visitor.op('connect_backup', {
      address: 'https://s3.us-east-2.amazonaws.com',
      bucket: 'mine',
      keyId: 'key',
      secretKey: 'secret',
    });
    expect(status).toBe(403);
  });
});

describe('the demo’s AI', () => {
  async function ask(visitor: Awaited<ReturnType<typeof visit>>['visitor'], id: DemoAskId) {
    const response = await visitor.postJson('/api/demo/ask', { ask: id });
    return { status: response.status, answer: await response.json<DemoAnswer>() };
  }

  it.each(DEMO_ASK_IDS)('does what “%s” asks, and says where to see it', async (id) => {
    const { visitor } = await visit();
    const { answer } = await ask(visitor, id);
    expect(answer).toMatchObject({
      says: expect.not.stringContaining('already'),
      next: { to: expect.stringMatching(/^\//) },
    });
  });

  it.each(['sink', 'deposit', 'renewal'] as const)(
    'waits for a yes before “%s” sends anything',
    async (id) => {
      // #given
      const { visitor } = await visit();
      // #when
      const { answer } = await ask(visitor, id);
      const approvalId = answer.next?.to.split('/').at(-1);
      const { body } = await visitor.op('get_approval', { approvalId });
      // #then
      expect([answer.isWaiting, body.status, body.agent]).toEqual([true, 'pending', 'Demo AI']);
    },
  );

  it.each(['sink', 'bank', 'receipt', 'deposit', 'move_in', 'listing', 'renewal', 'monday'] as const)(
    'doesn’t do “%s” twice',
    async (id) => {
      const { visitor } = await visit();
      await ask(visitor, id);
      const { answer } = await ask(visitor, id);
      expect(answer.says).toContain('already');
    },
  );

  it('leaves the bank lines it isn’t sure about', async () => {
    // #given
    const { visitor } = await visit();
    const clusterId = await clusterOf(visitor);
    const { body: before } = await visitor.op('list_bank_lines', { clusterId });
    // #when
    await ask(visitor, 'bank');
    const { body: after } = await visitor.op('list_bank_lines', { clusterId });
    // #then
    expect([before.lines.length, after.lines.length]).toEqual([5, 3]);
  });

  it('says which rentals the county charges too much for', async () => {
    const { visitor } = await visit();
    const { answer } = await ask(visitor, 'county');
    expect(answer.says).toMatch(/^Yes, on 2 of 3\..*\$487,000.*Cedar townhouse looks fair/s);
  });

  it('fills in what the tax sheet is missing, and asks about the rest', async () => {
    // #given
    const { visitor } = await visit();
    // #when
    const { answer } = await ask(visitor, 'taxes');
    // #then
    const { body } = await visitor.op('list_properties', { clusterId: await clusterOf(visitor) });
    const cedar = body.find(({ nickname }: { nickname: string }) => nickname === 'Cedar townhouse');
    expect(cedar.landSharePercent).toBe(21.1);
    expect(answer.says).toContain('repair or improvement?');
  });

  it('has a week worth reading about', async () => {
    const { visitor } = await visit();
    const { rent, spent, repairs, agents, open } = (await visitor.op('get_report')).body;
    const counts = [rent.count, spent.count, repairs.count, agents.count, open.length];
    expect(Math.min(...counts)).toBeGreaterThan(0);
  });

  it('rounds the year to whole dollars', async () => {
    const { visitor } = await visit();
    const { answer } = await ask(visitor, 'taxes');
    expect(answer.says.split('\n')[0]).not.toMatch(/\d\.\d/);
  });

  it('is told apart from the visitor in the log', async () => {
    // #given
    const { visitor } = await visit();
    await ask(visitor, 'receipt');
    // #when
    const { body } = await visitor.op('list_activity', { clusterId: await clusterOf(visitor), limit: 5 });
    // #then
    expect(JSON.stringify(body)).toContain('Demo AI');
  });

  it('doesn’t take just any question', async () => {
    const { visitor } = await visit();
    expect((await ask(visitor, 'joke' as DemoAskId)).status).toBe(400);
  });

  it('isn’t there on a real ypuf', async () => {
    const landlord = await browser().signIn('demo-ask@example.com');
    expect((await landlord.postJson('/api/demo/ask', { ask: 'week' })).status).toBe(404);
  });
});

describe('the hourly chores of a demo', () => {
  const inHours = (hours: number) => new Date(Date.now() + hours * 60 * 60 * 1000);
  const exists = (userId: string) => env.DB.prepare('SELECT 1 FROM "user" WHERE id = ?').bind(userId).first();

  it('keep a visitor for a day', async () => {
    const { visitor } = await visit();
    const { body } = await visitor.op('get_account');
    await removeOldGuests(env.DB, inHours(23));
    expect(await exists(body.user.id)).not.toBeNull();
  });

  it('then delete the visitor, the records, and the photos', async () => {
    // #given
    const { visitor } = await visit();
    const { body: account } = await visitor.op('get_account');
    const clusterId = account.clusters[0].id;
    const { body: files } = await visitor.op('list_files', { clusterId });
    // #when
    await removeOldGuests(env.DB, inHours(25));
    await sweepDeletedFiles(env.DB, env.FILES, NOW);
    // #then
    expect(await exists(account.user.id)).toBeNull();
    expect(Object.values(await rowCounts(clusterId)).every((count) => count === 0)).toBe(true);
    expect(await env.FILES.head(files[0].id)).toBeNull();
  });

  it('make a new sample each day, and only one', async () => {
    // #given
    const before = await newestSample();
    // #when
    await refreshSample(demoAt(new Date()));
    const sameDay = await newestSample();
    await refreshSample(demoAt(inHours(24)));
    // #then
    expect(sameDay.userId).toBe(before.userId);
    expect((await newestSample()).userId).not.toBe(before.userId);
  }, 60_000);
});

describe('the sample’s books', () => {
  it.each([
    ['2026-12-24', '2025-12-01'],
    ['2027-01-05', '2026-01-01'],
    ['2027-04-15', '2026-01-01'],
    ['2027-05-02', '2026-05-01'],
  ])('on %s go back to %s', (today, first) => {
    expect(firstDayOfBooks(today)).toBe(first);
  });
});

describe('the sample on any day of the year', () => {
  const DAYS = ['2027-01-01', '2027-02-28', '2027-03-31', '2027-07-04'];

  const sampleOn = async (day: string) => {
    const now = new Date(`${day}T15:00:00Z`);
    await env.DB.prepare("UPDATE demo_accounts SET is_ready = 0 WHERE kind = 'sample'").run();
    await refreshSample(demoAt(now));
    const { userId, clusterId } = await newestSample();
    const { execute } = await import('../src/server/execute.ts');
    const { actor: _, ...base } = contextFor(nobody, now);
    const ctx = { ...base, actor: { userId, agentName: null, canWrite: true } };
    return { clusterId, read: (name: string, input: object) => execute(ctx, name, input) };
  };

  it.each(DAYS)(
    'has one tenant who is late and one who paid half on %s',
    async (day) => {
      // #given
      const { clusterId, read } = await sampleOn(day);
      // #when
      const leases = (await read('list_leases', { clusterId })) as {
        tenants: { name: string }[];
        balance: string;
        isLate: boolean;
      }[];
      // #then
      const late = leases.filter(({ isLate }) => isLate);
      expect(late.map(({ tenants, balance }) => [tenants[0]?.name, balance])).toEqual([
        ['Marcus Bell', '1450.00'],
        ['Priya Shah', '745.00'],
      ]);
    },
    60_000,
  );

  it.each(['2027-01-13', ...DAYS])(
    'has a tenant who left, and paid for exactly the days until then, on %s',
    async (day) => {
      const { clusterId, read } = await sampleOn(day);
      const leases = (await read('list_leases', { clusterId })) as Lease[];
      expect(leases.find(({ movedOutOn }) => movedOutOn !== null)?.balance).toBe('0.00');
    },
    60_000,
  );

  it.each(['2026-12-25', '2027-01-04', ...DAYS])(
    'has a week worth reading about on %s',
    async (day) => {
      const { read } = await sampleOn(day);
      const { rent, spent, repairs, agents, open } = (await read('get_report', {})) as WeekReport;
      const counts = [rent.count, spent.count, repairs.count, agents.count, open.length];
      expect(Math.min(...counts)).toBeGreaterThan(0);
    },
    60_000,
  );
});
