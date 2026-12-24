import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { operations } from '../src/server/operations/index.ts';
import { forgetOldVisits } from '../src/server/visits.ts';
import { type Browser, browser } from './browser.ts';
import { JPEG } from './samples.ts';
import { asAgent, createUser, errorCode, leaseInput, NOW, propertyInput } from './support.ts';

let people = 0;

/** A person with a fresh code, and what an AI with nothing but a computer does with it. */
async function setUp({ canWrite = true } = {}) {
  people += 1;
  const person = await browser().signIn(`keys-${people}@example.com`);
  const newCode = async (): Promise<string> => (await person.op('create_agent_code', { canWrite })).body.code;
  const pair = async (code: string, name = 'Instinct') => {
    const response = await browser().postJson('/api/agent/pair', { code, name });
    // biome-ignore lint/suspicious/noExplicitAny: tests read both answers and problems
    return { status: response.status, body: (await response.json()) as any };
  };
  return { person, newCode, pair };
}

const withKey = (key: string, init: RequestInit = {}): RequestInit => ({
  ...init,
  headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
});

async function connected(options: { canWrite?: boolean } = {}) {
  const { person, newCode, pair } = await setUp(options);
  const { key } = (await pair(await newCode())).body as { key: string };
  const use = async (tool: string, input: unknown = {}) => {
    const init = withKey(key, { method: 'POST', body: JSON.stringify(input) });
    const response = await browser().fetch(`/api/agent/tools/${tool}`, init);
    // biome-ignore lint/suspicious/noExplicitAny: tests read many different result shapes
    return { status: response.status, body: (await response.json()) as any };
  };
  return { person, key, use };
}

const agentsOf = async (person: Browser) => (await person.op('list_agents')).body;

describe('letting an AI in with a code', () => {
  it('trades the code for a key, under the name the AI gives', async () => {
    const { person, newCode, pair } = await setUp();
    const { status, body } = await pair(await newCode());
    expect([status, body.key]).toEqual([201, expect.stringMatching(/^ypuf_[\w-]{43}$/)]);
    expect(await agentsOf(person)).toMatchObject([{ name: 'Instinct', canWrite: true }]);
  });

  it('takes a code the way people and AIs copy it', async () => {
    const { newCode, pair } = await setUp();
    expect((await pair(` ${(await newCode()).toLowerCase().replace('-', ' ')} `)).status).toBe(201);
  });

  it('works once', async () => {
    const { newCode, pair } = await setUp();
    const code = await newCode();
    await pair(code);
    expect((await pair(code)).status).toBe(404);
  });

  it('works for 15 minutes', async () => {
    const { newCode, pair } = await setUp();
    const code = await newCode();
    await env.DB.prepare(`UPDATE agent_codes SET expires_at = '2020-01-01T00:00:00.000Z'`).run();
    expect((await pair(code)).status).toBe(404);
  });

  it('forgets the last code when someone asks for a new one', async () => {
    const { newCode, pair } = await setUp();
    const first = await newCode();
    await newCode();
    expect((await pair(first)).status).toBe(404);
  });

  it('keeps neither the code nor the key where someone could read it', async () => {
    const { newCode, pair } = await setUp();
    const code = await newCode();
    const stored = async () =>
      JSON.stringify(
        await env.DB.batch([
          env.DB.prepare('SELECT * FROM agent_codes'),
          env.DB.prepare('SELECT * FROM agent_keys'),
        ]),
      );
    const before = await stored();
    const { key } = (await pair(code)).body;
    expect([before.includes(code), (await stored()).includes(key)]).toEqual([false, false]);
  });

  it('is up to a person', async () => {
    const sam = await createUser();
    expect(await errorCode(asAgent(sam)('create_agent_code', { canWrite: true }))).toBe('forbidden');
  });

  it.each(['Email', 'Autopay', ' ', '\n'])('doesn’t let an AI pass for ypuf itself: %j', async (name) => {
    const { person, newCode, pair } = await setUp();
    await pair(await newCode(), name);
    expect(await agentsOf(person)).toMatchObject([{ name: 'An agent' }]);
  });
});

describe('an AI with a key', () => {
  it('sees what it can do, without the long version', async () => {
    const { key } = await connected();
    const { tools } = await (await browser().fetch('/api/agent/tools', withKey(key))).json<{
      tools: { name: string; does: string }[];
    }>();
    const offered = [...operations.values()].filter(({ access }) => access !== 'person');
    expect(tools.map(({ name }) => name).toSorted()).toEqual(offered.map(({ name }) => name).toSorted());
    expect(JSON.stringify(tools).length).toBeLessThan(20_000);
  });

  it('sees what each one needs, so it doesn’t have to find out from an error', async () => {
    const { key } = await connected();
    const { tools } = await (await browser().fetch('/api/agent/tools', withKey(key))).json<{
      tools: { name: string; needs: string[] }[];
    }>();
    const needsOf = (tool: string) => tools.find(({ name }) => name === tool)?.needs;
    expect([needsOf('get_account'), needsOf('list_leases')]).toEqual([[], ['clusterId']]);
  });

  it('can look up how one of them works', async () => {
    const { key } = await connected();
    const tool = await (await browser().fetch('/api/agent/tools/get_property', withKey(key))).json();
    expect(tool).toMatchObject({
      name: 'get_property',
      input: { type: 'object', required: ['propertyId'] },
    });
  });

  it('works like any other AI: it does things, and is in the log by name', async () => {
    const { person, use } = await connected();
    const { body: account } = await use('get_account');
    const clusterId = account.clusters[0].id;
    await use('create_property', propertyInput(clusterId));
    const { body: activity } = await person.op('list_activity', { clusterId });
    expect(activity[0]).toMatchObject({ agent: 'Instinct', summary: 'Add 100 Test Creek Dr, Round Rock' });
  });

  it('asks before it texts a tenant, and gets the numbers after a yes', async () => {
    // #given
    const { person, use } = await connected();
    const clusterId = (await use('get_account')).body.clusters[0].id;
    const { id: propertyId } = (await use('create_property', propertyInput(clusterId))).body;
    const tenants = [{ name: 'Dana Ruiz', phone: '(512) 555-0147' }];
    const { id: leaseId } = (await use('create_lease', leaseInput(propertyId, { tenants }))).body;
    const { id: messageId } = (await use('draft_message', { leaseId, subject: 'Hi', body: 'Hello' })).body;
    // #when
    const { body: asked } = await use('text_message', { messageId });
    await person.op('decide_approval', { approvalId: asked.approvalId, approve: true });
    // #then
    const { body: answer } = await use('get_approval', { approvalId: asked.approvalId });
    expect([asked.status, answer.status, answer.message.phones]).toEqual([
      'needs_approval',
      'approved',
      [{ name: 'Dana Ruiz', phone: '(512) 555-0147' }],
    ]);
  });

  it('can’t change anything when the person said it may only look', async () => {
    const { use } = await connected({ canWrite: false });
    const clusterId = (await use('get_account')).body.clusters[0].id;
    expect((await use('create_property', propertyInput(clusterId))).status).toBe(403);
  });

  it('can’t do what only people may', async () => {
    const { use } = await connected();
    expect((await use('create_agent_code', { canWrite: true })).status).toBe(403);
  });

  it('can look at a photo', async () => {
    const { key, use } = await connected();
    const clusterId = (await use('get_account')).body.clusters[0].id;
    const link = (await use('create_upload', { clusterId, kind: 'receipt', name: 'r.jpg' })).body;
    const uploaded = await browser().fetch(link.uploadUrl, { method: 'PUT', body: JPEG });
    const { id: fileId } = await uploaded.json<{ id: string }>();
    const init = withKey(key, { method: 'POST', body: JSON.stringify({ fileId }) });
    const photo = await browser().fetch('/api/agent/tools/read_file', init);
    expect([photo.headers.get('content-type'), (await photo.arrayBuffer()).byteLength]).toEqual([
      'image/jpeg',
      JPEG.byteLength,
    ]);
  });

  it('can use the same key as a connector', async () => {
    const { key } = await connected();
    const init = withKey(key, {
      method: 'POST',
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'get_account', arguments: {} },
      }),
    });
    const headers = {
      ...(init.headers as Record<string, string>),
      accept: 'application/json, text/event-stream',
    };
    const text = await (await browser().fetch('/mcp', { ...init, headers })).text();
    expect(text).toContain('clusters');
  });

  it('is out the moment the person disconnects it', async () => {
    const { person, use } = await connected();
    const [{ id: agentId }] = await agentsOf(person);
    await person.op('disconnect_agent', { agentId });
    expect([(await use('get_account')).status, await agentsOf(person)]).toEqual([401, []]);
  });

  it('can’t be disconnected by someone else', async () => {
    const { person } = await connected();
    const [{ id: agentId }] = await agentsOf(person);
    const stranger = await browser().signIn('stranger-to-keys@example.com');
    expect((await stranger.op('disconnect_agent', { agentId })).status).toBe(404);
  });

  it.each(['', 'ypuf_nonsense', 'something-else'])('gets nowhere with a wrong key: %j', async (key) => {
    const response = await browser().fetch('/api/agent/tools', withKey(key));
    expect(response.status).toBe(401);
  });
});

describe('the page an AI reads first', () => {
  it('says how to connect to this very site, in plain text', async () => {
    const response = await browser().fetch('/agents.md');
    const text = await response.text();
    expect(response.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    for (const words of [
      'http://localhost:8787/api/agent/pair',
      'http://localhost:8787/mcp',
      'approveAt',
      'couldBeRule',
      'noPhone',
    ]) {
      expect(text).toContain(words);
    }
  });
});

describe('old codes', () => {
  it('are gone after the hourly cleanup', async () => {
    const { newCode } = await setUp();
    await newCode();
    await forgetOldVisits(env.DB, new Date(NOW.getTime() + 365 * 24 * 60 * 60 * 1000));
    expect(await env.DB.prepare('SELECT count(*) AS n FROM agent_codes').first('n')).toBe(0);
  });
});
