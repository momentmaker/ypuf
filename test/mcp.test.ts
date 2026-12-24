import { describe, expect, it } from 'vitest';
import { operations } from '../src/server/operations/index.ts';
import { connectAgent } from './agent.ts';
import { browser, ORIGIN } from './browser.ts';
import { JPEG } from './samples.ts';
import { propertyInput } from './support.ts';

async function connected(email: string, scope?: string) {
  const person = await browser().signIn(email);
  const agent = await connectAgent(person, scope ? { scope } : {});
  const account = await agent.call('get_account');
  return { person, agent, clusterId: account.data.clusters[0].id as string };
}

describe('connecting an agent', () => {
  it('tells a new agent where to sign in', async () => {
    const response = await browser().fetch('/mcp', { method: 'POST', body: '{}' });
    expect(response.status).toBe(401);
    const metadataUrl = /resource_metadata="([^"]+)"/.exec(
      response.headers.get('www-authenticate') ?? '',
    )?.[1];
    const metadata = await (await browser().fetch(metadataUrl ?? 'missing')).json();
    expect(metadata).toMatchObject({ resource: `${ORIGIN}/mcp` });
  });

  it('offers every operation except those kept for people', async () => {
    const { agent } = await connected('tools@example.com');
    const expected = [...operations.values()].filter((o) => o.access !== 'person').map((o) => o.name);
    expect((await agent.tools()).map((tool) => tool.name).sort()).toEqual(expected.sort());
  });

  it('offers a read-only agent only what reads', async () => {
    const { agent } = await connected('readonly@example.com', 'openid ypuf:read');
    const tools = await agent.tools();
    expect(tools.every((tool) => tool.annotations.readOnlyHint)).toBe(true);
    expect(tools.length).toBeGreaterThan(5);
  });

  it('spares an agent the patterns, which were a third of what it had to read', async () => {
    const { agent } = await connected('patterns@example.com');
    expect(JSON.stringify(await agent.tools())).not.toContain('"pattern"');
  });

  it('stops working the moment the person disconnects it', async () => {
    const { person, agent } = await connected('disconnect@example.com');
    const { body: agents } = await person.op('list_agents');
    expect(agents).toMatchObject([{ name: 'Test Agent', canWrite: true }]);
    await person.op('disconnect_agent', { agentId: agents[0].id });
    expect((await agent.send('tools/list', {})).status).toBe(401);
    expect((await person.op('list_agents')).body).toEqual([]);
  });
});

describe('an agent at work', () => {
  it('adds a property and files a receipt photo as an expense', async () => {
    const { person, agent, clusterId } = await connected('work@example.com');
    const property = await agent.call('create_property', propertyInput(clusterId));
    const expense = await agent.call('create_expense', {
      clusterId,
      propertyId: property.data.id,
      spentOn: '2026-12-01',
      amount: '61.27',
      category: 'supplies',
      vendor: 'Lowe’s',
    });
    const link = await agent.call('create_upload', {
      clusterId,
      kind: 'receipt',
      name: 'lowes.jpg',
      expenseId: expense.data.id,
    });
    await browser().fetch(link.data.uploadUrl, { method: 'PUT', body: JPEG });
    const { body } = await person.op('list_expenses', { clusterId });
    expect(body.expenses).toMatchObject([{ vendor: 'Lowe’s', amount: '61.27', fileCount: 1 }]);
    const { body: activity } = await person.op('list_activity', { clusterId });
    expect(new Set(activity.map((entry: { agent: string }) => entry.agent))).toEqual(new Set(['Test Agent']));
  });

  it('can look at a receipt', async () => {
    const { agent, clusterId } = await connected('look@example.com');
    const link = await agent.call('create_upload', { clusterId, kind: 'receipt', name: 'r.jpg' });
    const uploaded = await browser().fetch(link.data.uploadUrl, { method: 'PUT', body: JPEG });
    const { id } = await uploaded.json<{ id: string }>();
    const { content } = await agent.call('read_file', { fileId: id });
    expect(content[0]).toEqual({
      type: 'image',
      mimeType: 'image/jpeg',
      data: Buffer.from(JPEG).toString('base64'),
    });
  });

  it('is told to wait when it asks to delete', async () => {
    const { person, agent, clusterId } = await connected('wait@example.com');
    const property = await agent.call('create_property', propertyInput(clusterId));
    const asked = await agent.call('delete_property', { propertyId: property.data.id });
    expect(asked.data).toMatchObject({ status: 'needs_approval' });
    await person.op('decide_approval', { approvalId: asked.data.approvalId, approve: true });
    expect((await person.op('list_properties', { clusterId })).body).toEqual([]);
  });

  it('gets a readable error for a mistake', async () => {
    const { agent } = await connected('oops@example.com');
    const result = await agent.call('get_property', { propertyId: crypto.randomUUID() });
    expect(result.isError).toBe(true);
    expect(result.content[0]).toMatchObject({ type: 'text', text: expect.stringContaining('was not found') });
  });
});
