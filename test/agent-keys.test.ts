import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { operations } from '../src/server/operations/index.ts';
import { type Browser, browser, ORIGIN } from './browser.ts';
import { JPEG } from './samples.ts';
import { asAgent, createUser, errorCode, leaseInput, propertyInput } from './support.ts';

let people = 0;

/** A person who made a login for their AI. The password in it is the key. */
async function withLogin({ canWrite = true, name = 'Instinct' } = {}) {
  people += 1;
  const person = await browser().signIn(`keys-${people}@example.com`);
  const login = (await person.op('create_agent_login', { name, canWrite })).body as {
    id: string;
    key: string;
  };
  return { person, ...login };
}

const withKey = (key: string, init: RequestInit = {}): RequestInit => ({
  ...init,
  headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
});

async function connected(options: { canWrite?: boolean } = {}) {
  const { person, key } = await withLogin(options);
  const use = async (tool: string, input: unknown = {}) => {
    const init = withKey(key, { method: 'POST', body: JSON.stringify(input) });
    const response = await browser().fetch(`/api/agent/tools/${tool}`, init);
    // biome-ignore lint/suspicious/noExplicitAny: tests read many different result shapes
    return { status: response.status, body: (await response.json()) as any };
  };
  return { person, key, use };
}

const agentsOf = async (person: Browser) => (await person.op('list_agents')).body;

const form = (fields: Record<string, string>): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded', origin: ORIGIN },
  body: new URLSearchParams(fields).toString(),
});

describe('a login for an AI', () => {
  it('has a password, and shows up as waiting until the AI comes by', async () => {
    const { person, key } = await withLogin();
    expect(key).toMatch(/^ypuf_[\w-]{43}$/);
    expect(await agentsOf(person)).toMatchObject([{ name: 'Instinct', canWrite: true, isExpected: true }]);
  });

  it('stops waiting once the AI used it', async () => {
    const { person, use } = await connected();
    await use('get_account');
    expect(await agentsOf(person)).toMatchObject([{ name: 'Instinct', isExpected: false }]);
  });

  it('isn’t kept where someone could read it', async () => {
    const { key } = await withLogin();
    const { results } = await env.DB.prepare('SELECT * FROM agent_keys').all();
    expect(JSON.stringify(results)).not.toContain(key);
  });

  it('is up to a person', async () => {
    const sam = await createUser();
    const attempt = asAgent(sam)('create_agent_login', { name: 'Friend', canWrite: true });
    expect(await errorCode(attempt)).toBe('forbidden');
  });

  it.each(['Email', 'autopay'])('can’t be named like ypuf itself: %s', async (name) => {
    const { person } = await withLogin({ name });
    expect(await agentsOf(person)).toMatchObject([{ name: 'An agent' }]);
  });
});

describe('the page where an AI signs in with its vault', () => {
  async function signedIn(key: string) {
    const agent = browser();
    const answer = await agent.fetch('/agent/sign-in', form({ username: 'Instinct', password: key }));
    return { agent, answer };
  }

  it('is an ordinary sign-in form that a vault can fill in', async () => {
    const page = await (await browser().fetch('/agent')).text();
    expect(page).toContain('type="password"');
    expect(page).toContain('autocomplete="current-password"');
  });

  it('never shows the password again, not even to the AI', async () => {
    const { key } = await withLogin();
    const { agent, answer } = await signedIn(key);
    const page = await (await agent.fetch('/agent')).text();
    expect([answer.status, answer.headers.get('location')]).toEqual([303, '/agent']);
    expect(answer.headers.get('set-cookie')).toMatch(/HttpOnly; Secure; SameSite=Strict/);
    expect([page.includes('Instinct'), page.includes(key)]).toEqual([true, false]);
  });

  it('says so when the password is wrong', async () => {
    const { answer } = await signedIn('ypuf_wrong');
    expect([answer.status, await answer.text()]).toEqual([401, expect.stringContaining('doesn’t work')]);
  });

  it('does what the AI types in, under its own name', async () => {
    // #given
    const { person, key } = await withLogin();
    const { agent } = await signedIn(key);
    const clusterId = (await person.op('get_account')).body.clusters[0].id;
    // #when
    const input = JSON.stringify(propertyInput(clusterId));
    const page = await (await agent.fetch('/agent', form({ tool: 'create_property', input }))).text();
    // #then
    const { body: activity } = await person.op('list_activity', { clusterId });
    expect(page).toContain('&quot;id&quot;');
    expect(activity[0]).toMatchObject({ agent: 'Instinct', summary: 'Add 100 Test Creek Dr, Round Rock' });
  });

  it('explains a mistake, and keeps what was typed', async () => {
    const { key } = await withLogin();
    const { agent } = await signedIn(key);
    const page = await (
      await agent.fetch('/agent', form({ tool: 'list_leases', input: '{"wrong": 1' }))
    ).text();
    expect(page).toContain('not valid JSON');
    expect(page).toContain('{&quot;wrong&quot;: 1');
  });

  it('shows names from the records as words, never as part of the page', async () => {
    // #given
    const { person, key } = await withLogin();
    const { agent } = await signedIn(key);
    await person.op('create_cluster', { name: '<script>alert(1)</script>' });
    // #when
    const page = await (await agent.fetch('/agent', form({ tool: 'get_account', input: '{}' }))).text();
    // #then
    expect([page.includes('<script>'), page.includes('&lt;script&gt;')]).toEqual([false, true]);
  });

  it('is closed to forms on other sites', async () => {
    const { key } = await withLogin();
    const { agent } = await signedIn(key);
    const init = form({ tool: 'get_account', input: '{}' });
    const headers = { ...(init.headers as Record<string, string>), origin: 'https://evil.example' };
    expect((await agent.fetch('/agent', { ...init, headers })).status).toBe(403);
  });

  it('is closed the moment the person disconnects the AI', async () => {
    const { person, key, id: agentId } = await withLogin();
    const { agent } = await signedIn(key);
    await person.op('disconnect_agent', { agentId });
    expect(await (await agent.fetch('/agent')).text()).toContain('type="password"');
  });

  it('doesn’t let the AI’s cookie into the person’s own pages', async () => {
    const { key } = await withLogin();
    const { agent } = await signedIn(key);
    expect((await agent.op('get_account')).status).toBe(401);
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
    expect((await use('create_agent_login', { name: 'Friend', canWrite: true })).status).toBe(403);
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

  it('can send the login the way curl does', async () => {
    const { key } = await connected();
    const authorization = `Basic ${Buffer.from(`Instinct:${key}`).toString('base64')}`;
    expect((await browser().fetch('/api/agent/tools', { headers: { authorization } })).status).toBe(200);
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
      'http://localhost:8787/agent',
      'http://localhost:8787/api/agent/tools',
      'http://localhost:8787/mcp',
      'approveAt',
      'couldBeRule',
      'noPhone',
    ]) {
      expect(text).toContain(words);
    }
  });
});
