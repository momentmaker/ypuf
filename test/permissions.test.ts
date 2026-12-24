import { beforeAll, describe, expect, it } from 'vitest';
import { operations } from '../src/server/operations/index.ts';
import type { Role } from '../src/shared/roles.ts';
import { JPEG } from './samples.ts';
import {
  addMember,
  asAgent,
  asPerson,
  createUser,
  errorCode,
  propertyInput,
  sendFile,
  type TestUser,
} from './support.ts';

const RANK: Record<Role, number> = { viewer: 1, manager: 2, admin: 3 };

interface Fixture {
  clusterId: string;
  propertyId: string;
  ownerId: string;
  expenseId: string;
  fileId: string;
  invitationId: string;
  approvalId: string;
  billId: string;
  draftId: string;
  unitId: string;
  otherUnitId: string;
  repairId: string;
  doneRepairId: string;
  vendorId: string;
  stickerId: string;
  bystander: TestUser;
}

interface Rule {
  role: Role;
  input: (fixture: Fixture) => Record<string, unknown>;
}

const CLUSTER_RULES: Record<string, Rule> = {
  rename_cluster: { role: 'admin', input: (f) => ({ clusterId: f.clusterId, name: 'Renamed' }) },
  delete_cluster: { role: 'admin', input: (f) => ({ clusterId: f.clusterId }) },
  list_members: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId }) },
  invite_member: {
    role: 'admin',
    input: (f) => ({ clusterId: f.clusterId, email: 'new@example.com', role: 'viewer' }),
  },
  revoke_invitation: { role: 'admin', input: (f) => ({ invitationId: f.invitationId }) },
  change_member_role: {
    role: 'admin',
    input: (f) => ({ clusterId: f.clusterId, userId: f.bystander.id, role: 'manager' }),
  },
  remove_member: { role: 'admin', input: (f) => ({ clusterId: f.clusterId, userId: f.bystander.id }) },
  leave_cluster: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId }) },
  list_owners: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId }) },
  create_owner: {
    role: 'manager',
    input: (f) => ({ clusterId: f.clusterId, name: 'Test LLC', kind: 'llc' }),
  },
  update_owner: { role: 'manager', input: (f) => ({ ownerId: f.ownerId, name: 'Other LLC' }) },
  delete_owner: { role: 'admin', input: (f) => ({ ownerId: f.ownerId }) },
  set_property_owners: {
    role: 'manager',
    input: (f) => ({ propertyId: f.propertyId, owners: [{ ownerId: f.ownerId, percent: 50 }] }),
  },
  list_properties: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId }) },
  get_property: { role: 'viewer', input: (f) => ({ propertyId: f.propertyId }) },
  create_property: { role: 'manager', input: (f) => propertyInput(f.clusterId) },
  update_property: { role: 'manager', input: (f) => ({ propertyId: f.propertyId, nickname: 'Creek house' }) },
  transfer_property: {
    role: 'admin',
    input: (f) => ({ propertyId: f.propertyId, toUserId: f.bystander.id }),
  },
  delete_property: { role: 'admin', input: (f) => ({ propertyId: f.propertyId }) },
  set_units: {
    role: 'manager',
    input: (f) => ({
      propertyId: f.propertyId,
      units: [
        { unitId: f.unitId, name: 'Front' },
        { unitId: f.otherUnitId, name: 'Back' },
        { name: 'Attic' },
      ],
    }),
  },
  delete_unit: { role: 'admin', input: (f) => ({ unitId: f.unitId }) },
  list_expenses: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId }) },
  create_expense: {
    role: 'manager',
    input: (f) => ({ clusterId: f.clusterId, spentOn: '2026-05-01', amount: '10.00', category: 'repairs' }),
  },
  update_expense: { role: 'manager', input: (f) => ({ expenseId: f.expenseId, amount: '11.00' }) },
  delete_expense: { role: 'manager', input: (f) => ({ expenseId: f.expenseId }) },
  summarize_expenses: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId, year: 2026 }) },
  list_bills: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId }) },
  create_bill: {
    role: 'manager',
    input: (f) => ({ propertyId: f.propertyId, title: 'HOA dues', category: 'other', dueOn: '2027-01-15' }),
  },
  update_bill: { role: 'manager', input: (f) => ({ billId: f.billId, amount: '11.00' }) },
  pay_bill: { role: 'manager', input: (f) => ({ billId: f.billId, paidOn: '2026-12-23' }) },
  delete_bill: { role: 'manager', input: (f) => ({ billId: f.billId }) },
  list_repairs: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId }) },
  get_repair: { role: 'viewer', input: (f) => ({ repairId: f.repairId }) },
  create_repair: { role: 'manager', input: (f) => ({ propertyId: f.propertyId, title: 'Door sticks' }) },
  update_repair: { role: 'manager', input: (f) => ({ repairId: f.repairId, urgency: 'low' }) },
  schedule_repair: { role: 'manager', input: (f) => ({ repairId: f.repairId, scheduledOn: '2026-12-28' }) },
  finish_repair: { role: 'manager', input: (f) => ({ repairId: f.repairId, doneOn: '2026-12-23' }) },
  reopen_repair: { role: 'manager', input: (f) => ({ repairId: f.doneRepairId }) },
  delete_repair: { role: 'manager', input: (f) => ({ repairId: f.repairId }) },
  list_vendors: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId }) },
  create_vendor: { role: 'manager', input: (f) => ({ clusterId: f.clusterId, name: 'Fixture Electric' }) },
  update_vendor: { role: 'manager', input: (f) => ({ vendorId: f.vendorId, trade: 'Plumber' }) },
  delete_vendor: { role: 'manager', input: (f) => ({ vendorId: f.vendorId }) },
  list_stickers: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId }) },
  create_sticker: {
    role: 'manager',
    input: (f) => ({ propertyId: f.propertyId, unitId: f.otherUnitId }),
  },
  update_sticker: { role: 'manager', input: (f) => ({ stickerId: f.stickerId, isOn: false }) },
  replace_sticker: { role: 'manager', input: (f) => ({ stickerId: f.stickerId }) },
  create_upload: {
    role: 'manager',
    input: (f) => ({ clusterId: f.clusterId, kind: 'receipt', name: 'r.jpg', expenseId: f.expenseId }),
  },
  list_files: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId }) },
  read_file: { role: 'viewer', input: (f) => ({ fileId: f.fileId }) },
  update_file: { role: 'manager', input: (f) => ({ fileId: f.fileId, propertyId: f.propertyId }) },
  delete_file: { role: 'manager', input: (f) => ({ fileId: f.fileId }) },
  list_approvals: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId }) },
  get_approval: { role: 'viewer', input: (f) => ({ approvalId: f.approvalId }) },
  decide_approval: { role: 'manager', input: (f) => ({ approvalId: f.approvalId, approve: false }) },
  draft_records: {
    role: 'manager',
    input: (f) => ({
      clusterId: f.clusterId,
      expenses: [{ source: 'row 9', spentOn: '2026-05-01', amount: '10.00', category: 'repairs' }],
    }),
  },
  list_drafts: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId }) },
  decide_drafts: { role: 'manager', input: (f) => ({ clusterId: f.clusterId, add: [f.draftId] }) },
  list_activity: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId }) },
};

const ACCOUNT_OPERATIONS = [
  'get_account',
  'get_home',
  'create_cluster',
  'accept_invitation',
  'export_everything',
  'list_agents',
  'disconnect_agent',
  'delete_account',
  'get_backup',
  'connect_backup',
  'run_backup',
  'disconnect_backup',
  'look_up_price',
  'set_price_sharing',
];
const PERSON_ONLY = [
  'accept_invitation',
  'connect_backup',
  'decide_approval',
  'decide_drafts',
  'delete_account',
  'disconnect_agent',
  'disconnect_backup',
  'set_price_sharing',
];

async function buildFixture(member: { user: TestUser; role: Role } | null): Promise<Fixture> {
  const admin = await createUser('Admin');
  const bystander = await createUser('Bystander');
  const { clusterId } = admin;
  await addMember(clusterId, bystander, 'viewer');
  if (member) await addMember(clusterId, member.user, member.role);
  const call = asPerson(admin);
  const property = await call('create_property', propertyInput(clusterId));
  const { units } = await call('set_units', {
    propertyId: property.id,
    units: [{ name: 'A' }, { name: 'B' }],
  });
  const owner = await call('create_owner', { clusterId, name: 'Fixture LLC', kind: 'llc' });
  const expense = await call('create_expense', {
    clusterId,
    propertyId: property.id,
    spentOn: '2026-04-01',
    amount: '25.00',
    category: 'repairs',
  });
  const invitation = await call('invite_member', { clusterId, email: 'pending@example.com', role: 'viewer' });
  const bill = await call('create_bill', {
    propertyId: property.id,
    title: 'Insurance',
    category: 'insurance',
    amount: '1910.00',
    dueOn: '2027-01-10',
  });
  const vendor = await call('create_vendor', { clusterId, name: 'Fixture Plumbing' });
  const repair = await call('create_repair', { propertyId: property.id, title: 'Sink leaks' });
  const doneRepair = await call('create_repair', { propertyId: property.id, title: 'Loose knob' });
  await call('finish_repair', { repairId: doneRepair.id, doneOn: '2026-12-20' });
  const sticker = await call('create_sticker', { propertyId: property.id, unitId: units[0].id });
  const link = await call('create_upload', { clusterId, kind: 'receipt', name: 'r.jpg' });
  const file = await sendFile(link.uploadUrl, JPEG);
  const parked = await asAgent(admin)('delete_expense', { expenseId: expense.id });
  await call('draft_records', {
    clusterId,
    expenses: [{ source: 'row 2', spentOn: '2026-04-02', amount: '26.00', category: 'repairs' }],
  });
  const drafts = await call('list_drafts', { clusterId });
  return {
    clusterId,
    propertyId: property.id,
    ownerId: owner.id,
    expenseId: expense.id,
    fileId: file.id,
    invitationId: invitation.id,
    approvalId: parked.approvalId,
    billId: bill.id,
    draftId: drafts.expenses[0].id,
    unitId: units[0].id,
    otherUnitId: units[1].id,
    repairId: repair.id,
    doneRepairId: doneRepair.id,
    vendorId: vendor.id,
    stickerId: sticker.id,
    bystander,
  };
}

describe('permissions', () => {
  it('has a rule for every operation', () => {
    const listed = [...Object.keys(CLUSTER_RULES), ...ACCOUNT_OPERATIONS].sort();
    expect([...operations.keys()].sort()).toEqual(listed);
  });

  it('keeps identity, approval decisions, and where backups go away from agents', () => {
    const personOnly = [...operations.values()].filter((o) => o.access === 'person').map((o) => o.name);
    expect(personOnly.sort()).toEqual(PERSON_ONLY);
  });

  describe.each(Object.entries(CLUSTER_RULES))('%s', (name, rule) => {
    let outsider: TestUser;
    beforeAll(async () => {
      outsider = await createUser('Outsider');
    });

    it('looks nonexistent to someone outside the cluster', async () => {
      const fixture = await buildFixture(null);
      expect(await errorCode(asPerson(outsider)(name, rule.input(fixture)))).toBe('not_found');
    });

    it.each(['viewer', 'manager', 'admin'] as const)('applies the role rule to a %s', async (role) => {
      const user = await createUser('Member');
      const fixture = await buildFixture({ user, role });
      const code = await errorCode(asPerson(user)(name, rule.input(fixture)));
      expect(code).toBe(RANK[role] >= RANK[rule.role] ? 'no error' : 'forbidden');
    });

    it('gives an agent no more access than its person', async () => {
      const user = await createUser('Member');
      const fixture = await buildFixture({ user, role: 'viewer' });
      const code = await errorCode(asAgent(user)(name, rule.input(fixture)));
      const allowed = rule.role === 'viewer' && !PERSON_ONLY.includes(name);
      expect(code).toBe(allowed ? 'no error' : 'forbidden');
    });

    it('refuses changes from a read-only agent', async () => {
      const user = await createUser('Member');
      const fixture = await buildFixture({ user, role: 'admin' });
      const code = await errorCode(asAgent(user, { canWrite: false })(name, rule.input(fixture)));
      expect(code).toBe(operations.get(name)?.access === 'read' ? 'no error' : 'forbidden');
    });
  });
});
