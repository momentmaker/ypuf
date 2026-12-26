import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { operations } from '../src/server/operations/index.ts';
import { JPEG } from './samples.ts';
import {
  addMember,
  asAgent,
  asPerson,
  createUser,
  errorCode,
  NOW,
  propertyInput,
  sendFile,
  sentEmails,
} from './support.ts';

const EIGHT_DAYS = 8 * 24 * 60 * 60 * 1000;

async function parkedDeletion() {
  const sam = await createUser();
  const property = await asPerson(sam)('create_property', propertyInput(sam.clusterId));
  const parked = await asAgent(sam)('delete_property', { propertyId: property.id });
  const propertyExists = async () =>
    (await errorCode(asPerson(sam)('get_property', { propertyId: property.id }))) === 'no error';
  return { sam, property, parked, propertyExists };
}

describe('approvals', () => {
  it('covers everything that deletes, invites, writes to a tenant, spends money, or changes access', () => {
    const waiting = [...operations.values()].filter((o) => o.access === 'approval').map((o) => o.name);
    expect(waiting.sort()).toEqual([
      'answer_application',
      'book_repair',
      'change_member_role',
      'delete_application',
      'delete_bill',
      'delete_cluster',
      'delete_equipment',
      'delete_expense',
      'delete_expense_name',
      'delete_file',
      'delete_lease',
      'delete_listing',
      'delete_message',
      'delete_notice',
      'delete_own_paper',
      'delete_owner',
      'delete_property',
      'delete_rent_entry',
      'delete_repair',
      'delete_unit',
      'delete_vendor',
      'invite_member',
      'leave_cluster',
      'remove_member',
      'replace_inbox',
      'replace_sticker',
      'revoke_invitation',
      'send_for_signing',
      'send_message',
      'send_own_paper',
      'send_signing_again',
      'send_walk_through',
      'set_how_to_pay',
      'take_applications',
      'text_message',
      'transfer_property',
      'turn_off_inbox',
    ]);
  });

  it("holds an agent's deletion until a person approves it", async () => {
    const { sam, parked, propertyExists } = await parkedDeletion();
    expect(parked).toMatchObject({
      status: 'needs_approval',
      summary: 'Delete 100 Test Creek Dr, Round Rock',
      approveAt: `http://localhost:8787/approvals/${parked.approvalId}`,
    });
    expect(await propertyExists()).toBe(true);
    await asPerson(sam)('decide_approval', { approvalId: parked.approvalId, approve: true });
    expect(await propertyExists()).toBe(false);
  });

  it('does nothing when a person says no', async () => {
    const { sam, parked, propertyExists } = await parkedDeletion();
    await asPerson(sam)('decide_approval', { approvalId: parked.approvalId, approve: false });
    expect(await propertyExists()).toBe(true);
    const { status } = (await asAgent(sam)('list_approvals', { clusterId: sam.clusterId }))[0];
    expect(status).toBe('rejected');
  });

  it('cannot be decided by the agent', async () => {
    const { sam, parked, propertyExists } = await parkedDeletion();
    const attempt = asAgent(sam)('decide_approval', { approvalId: parked.approvalId, approve: true });
    expect(await errorCode(attempt)).toBe('forbidden');
    expect(await propertyExists()).toBe(true);
  });

  it('cannot be decided twice', async () => {
    const { sam, parked } = await parkedDeletion();
    const decide = () => asPerson(sam)('decide_approval', { approvalId: parked.approvalId, approve: true });
    const results = await Promise.all([errorCode(decide()), errorCode(decide())]);
    expect(results.sort()).toEqual(['conflict', 'no error']);
  });

  it('needs the role the action itself needs', async () => {
    const { sam, parked, propertyExists } = await parkedDeletion();
    const ana = await createUser('Ana');
    await addMember(sam.clusterId, ana, 'manager');
    const attempt = asPerson(ana)('decide_approval', { approvalId: parked.approvalId, approve: true });
    expect(await errorCode(attempt)).toBe('forbidden');
    expect(await propertyExists()).toBe(true);
  });

  it('expires after a week', async () => {
    const { sam, parked, propertyExists } = await parkedDeletion();
    const later = asPerson(sam, { now: new Date(NOW.getTime() + EIGHT_DAYS) });
    expect(await errorCode(later('decide_approval', { approvalId: parked.approvalId, approve: true }))).toBe(
      'conflict',
    );
    expect((await later('list_approvals', { clusterId: sam.clusterId }))[0].status).toBe('expired');
    expect(await propertyExists()).toBe(true);
  });

  it('records a failure when the action is no longer possible', async () => {
    const { sam, property, parked } = await parkedDeletion();
    await asPerson(sam)('delete_property', { propertyId: property.id });
    const attempt = asPerson(sam)('decide_approval', { approvalId: parked.approvalId, approve: true });
    expect(await errorCode(attempt)).toBe('not_found');
    const [approval] = await asPerson(sam)('list_approvals', { clusterId: sam.clusterId });
    expect(approval).toMatchObject({ status: 'failed', failure: expect.stringContaining('found') });
  });

  it('sends no invitation email until approved', async () => {
    const sam = await createUser();
    const email = `held-${sam.id}@example.com`;
    const parked = await asAgent(sam)('invite_member', { clusterId: sam.clusterId, email, role: 'admin' });
    expect(parked.summary).toBe(`Invite ${email} to My rentals as admin`);
    expect(sentEmails.some((m) => m.to === email)).toBe(false);
    await asPerson(sam)('decide_approval', { approvalId: parked.approvalId, approve: true });
    expect(sentEmails.some((m) => m.to === email)).toBe(true);
  });

  describe('what it is about', () => {
    async function records() {
      const sam = await createUser();
      const { clusterId } = sam;
      const call = asPerson(sam);
      const { id: propertyId } = await call('create_property', propertyInput(clusterId));
      const { id: expenseId } = await call('create_expense', {
        clusterId,
        propertyId,
        spentOn: '2026-10-08',
        amount: '54.20',
        category: 'supplies',
        vendor: 'Lowe’s',
        description: 'Bulbs, door stop',
      });
      const ask = async (operation: string, input: Record<string, unknown>) => {
        const { approvalId } = await asAgent(sam)(operation, input);
        return { approvalId, seen: () => call('get_approval', { approvalId }) };
      };
      return { call, clusterId, propertyId, expenseId, ask };
    }

    it('shows the whole expense and its property', async () => {
      const { clusterId, propertyId, expenseId, ask } = await records();
      const { seen } = await ask('delete_expense', { expenseId });
      expect(await seen()).toMatchObject({
        clusterId,
        propertyId,
        expense: { id: expenseId, spentOn: '2026-10-08', amount: '54.20', description: 'Bulbs, door stop' },
        bill: null,
        file: null,
      });
    });

    it('shows the whole bill and its property', async () => {
      const { call, propertyId, ask } = await records();
      const bill = { title: 'HOA dues', category: 'other', amount: '185.00', dueOn: '2027-01-02' };
      const { id: billId } = await call('create_bill', { propertyId, ...bill });
      const { seen } = await ask('delete_bill', { billId });
      expect(await seen()).toMatchObject({ propertyId, bill });
    });

    it('shows a receipt with the expense it proves', async () => {
      const { call, clusterId, propertyId, expenseId, ask } = await records();
      const link = await call('create_upload', { clusterId, kind: 'receipt', name: 'r.jpg', expenseId });
      const { id: fileId } = await sendFile(link.uploadUrl, JPEG);
      const { seen } = await ask('delete_file', { fileId });
      expect(await seen()).toMatchObject({ propertyId, file: { id: fileId }, expense: { id: expenseId } });
    });

    it('shows only the property when that is all there is', async () => {
      const { propertyId, ask } = await records();
      const { seen } = await ask('delete_property', { propertyId });
      expect(await seen()).toMatchObject({ propertyId, expense: null, bill: null, file: null });
    });

    it('still opens once the record is gone', async () => {
      const { call, expenseId, ask } = await records();
      const { approvalId, seen } = await ask('delete_expense', { expenseId });
      await call('decide_approval', { approvalId, approve: true });
      expect(await seen()).toMatchObject({ status: 'approved', propertyId: null, expense: null });
    });
  });

  it('lets a person act without a second step', async () => {
    const { sam, property, propertyExists } = await parkedDeletion();
    await asPerson(sam)('delete_property', { propertyId: property.id });
    expect(await propertyExists()).toBe(false);
  });
});

describe('activity', () => {
  it('names the agent and the person', async () => {
    const sam = await createUser();
    await asAgent(sam)('create_property', propertyInput(sam.clusterId));
    const [entry] = await asPerson(sam)('list_activity', { clusterId: sam.clusterId });
    expect(entry).toMatchObject({
      person: 'Sam',
      agent: 'Claude',
      operation: 'create_property',
      summary: 'Add 100 Test Creek Dr, Round Rock',
    });
  });

  it('credits an approved action to the approver and the agent', async () => {
    const { sam, parked } = await parkedDeletion();
    const ana = await createUser('Ana');
    await addMember(sam.clusterId, ana, 'admin');
    await asPerson(ana)('decide_approval', { approvalId: parked.approvalId, approve: true });
    const [entry] = await asPerson(sam)('list_activity', { clusterId: sam.clusterId });
    expect(entry).toMatchObject({ person: 'Ana', agent: 'Claude', operation: 'delete_property' });
  });

  it('keeps what an edit replaced', async () => {
    const sam = await createUser();
    const { id } = await asPerson(sam)('create_property', propertyInput(sam.clusterId, { bedrooms: 3 }));
    await asPerson(sam)('update_property', { propertyId: id, bedrooms: 4 });
    const [entry] = await asPerson(sam)('list_activity', { clusterId: sam.clusterId });
    expect(entry.before).toMatchObject({ bedrooms: 3 });
  });

  it('records nothing when a change is refused', async () => {
    const sam = await createUser();
    const blocked = asPerson(sam, { vars: { PROPERTY_LIMIT: '0' } as never });
    await errorCode(blocked('create_property', propertyInput(sam.clusterId)));
    const { count } = (await env.DB.prepare('SELECT count(*) AS count FROM activity_log WHERE user_id = ?')
      .bind(sam.id)
      .first<{ count: number }>()) ?? { count: -1 };
    expect(count).toBe(0);
  });
});
