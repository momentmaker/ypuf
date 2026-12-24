import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LeaseDetail } from '../src/shared/records.ts';
import {
  asAgent,
  asPerson,
  createUser,
  errorCode,
  errorMessage,
  leaseInput,
  propertyInput,
  sentEmails,
} from './support.ts';

const TEXT = { subject: 'December rent', body: 'Hi Dana, the rent for December is still open.' };

async function setUp(tenants?: Record<string, unknown>[]) {
  const sam = await createUser();
  const call = asPerson(sam);
  const { id: propertyId } = await call('create_property', propertyInput(sam.clusterId));
  const { id: leaseId } = await call('create_lease', leaseInput(propertyId, tenants ? { tenants } : {}));
  const agent = asAgent(sam);
  const { id: messageId } = await agent('draft_message', { leaseId, ...TEXT });
  const message = async () => ((await call('get_lease', { leaseId })) as LeaseDetail).messages[0];
  const needs = async () => (await call('get_home', { today: '2026-10-01' })).homes[0].needs;
  return { sam, call, agent, propertyId, leaseId, messageId, message, needs };
}

describe('messages to tenants', () => {
  beforeEach(() => {
    sentEmails.length = 0;
  });

  it('go out in the name of the owner, and answers go to them', async () => {
    const { sam, call, messageId } = await setUp();
    await call('send_message', { messageId });
    expect(sentEmails).toEqual([
      {
        to: ['dana@example.com'],
        subject: TEXT.subject,
        text: TEXT.body,
        fromName: sam.name,
        replyTo: sam.email,
      },
    ]);
  });

  it('wait for a person when an agent wants to send one', async () => {
    // #given
    const { call, agent, messageId } = await setUp();
    // #when
    const { approvalId } = await agent('send_message', { messageId });
    // #then
    expect(sentEmails).toEqual([]);
    expect(await call('get_approval', { approvalId })).toMatchObject({
      message: { ...TEXT, to: ['dana@example.com'], agent: 'Claude' },
    });
    await call('decide_approval', { approvalId, approve: true });
    expect(sentEmails).toHaveLength(1);
  });

  it('cannot change while a person is asked to send them', async () => {
    const { agent, messageId, message } = await setUp();
    await agent('send_message', { messageId });
    const attempt = agent('update_message', { messageId, body: 'Pay me elsewhere' });
    expect(await errorCode(attempt)).toBe('conflict');
    expect((await message())?.body).toBe(TEXT.body);
  });

  it('keep their address while a person is asked to send them', async () => {
    const { agent, leaseId, messageId, message } = await setUp();
    await agent('send_message', { messageId });
    const tenants = [{ name: 'Dana Ruiz', email: 'someone-else@example.com' }];
    await agent('update_lease', { leaseId, tenants });
    expect((await message())?.to).toEqual(['dana@example.com']);
  });

  it('follow a tenant to a new address until then', async () => {
    const { call, leaseId, message } = await setUp();
    await call('update_lease', { leaseId, tenants: [{ name: 'Dana Ruiz', email: 'new@example.com' }] });
    expect((await message())?.to).toEqual(['new@example.com']);
  });

  it('go out once', async () => {
    const { call, messageId } = await setUp();
    await call('send_message', { messageId });
    expect(await errorCode(call('send_message', { messageId }))).toBe('conflict');
    expect(sentEmails).toHaveLength(1);
  });

  it('stay unsent when the email does not go out', async () => {
    // #given
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { sam, messageId, message } = await setUp();
    const sendEmail = async () => Promise.reject(new Error('down'));
    // #when
    const attempt = asPerson(sam, { tools: { sendEmail } })('send_message', { messageId });
    // #then
    expect(await errorCode(attempt)).toBe('unavailable');
    expect((await message())?.sentAt).toBeNull();
  });

  it('need an address', async () => {
    const { call, messageId } = await setUp([{ name: 'Dana Ruiz' }]);
    expect(await errorMessage(call('send_message', { messageId }))).toContain('No tenant');
  });

  it('stop at a daily limit, so nobody can use ypuf for spam', async () => {
    // #given
    const { call, leaseId, messageId } = await setUp();
    for (let i = 0; i < 30; i++) {
      const { id } = await call('draft_message', { leaseId, ...TEXT });
      await call('send_message', { messageId: id });
    }
    // #when
    const attempt = call('send_message', { messageId });
    // #then
    expect(await errorCode(attempt)).toBe('limit_reached');
  });

  it('stay in the records once they are sent', async () => {
    const { call, messageId } = await setUp();
    await call('mark_message_sent', { messageId });
    expect(await errorCode(call('delete_message', { messageId }))).toBe('conflict');
  });

  it('light a window when an agent wrote one, until it is sent', async () => {
    const { call, leaseId, messageId, needs } = await setUp();
    expect(await needs()).toMatchObject([
      { kind: 'message', id: messageId, recordId: leaseId, title: TEXT.subject },
    ]);
    await call('mark_message_sent', { messageId });
    expect(await needs()).toEqual([]);
  });

  it('become a question at the property when an agent asks to send one', async () => {
    const { agent, messageId, needs } = await setUp();
    await agent('send_message', { messageId });
    expect(await needs()).toMatchObject([{ kind: 'request', agent: 'Claude' }]);
  });
});
