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
  nameId: string;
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
      units: [{ unitId: f.unitId, name: 'Front' }, { name: 'Back' }],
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
  create_payment: {
    role: 'manager',
    input: (f) => ({
      clusterId: f.clusterId,
      spentOn: '2026-05-01',
      amount: '10.00',
      parts: [
        { category: 'mortgage_interest', amount: '6.00' },
        { category: 'principal', amount: '4.00' },
      ],
    }),
  },
  split_expense: {
    role: 'manager',
    input: (f) => ({
      expenseId: f.expenseId,
      parts: [
        { category: 'repairs', amount: '15.00' },
        { category: 'supplies', amount: '10.00' },
      ],
    }),
  },
  list_expense_names: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId }) },
  create_expense_name: {
    role: 'manager',
    input: (f) => ({ clusterId: f.clusterId, name: 'Pool guy', category: 'cleaning_maintenance' }),
  },
  update_expense_name: { role: 'manager', input: (f) => ({ nameId: f.nameId, name: 'Fix-it man' }) },
  delete_expense_name: { role: 'manager', input: (f) => ({ nameId: f.nameId }) },
  get_tax_worksheet: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId, year: 2026 }) },
  check_tax_year: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId, year: 2026 }) },
  advise_on_work: {
    role: 'viewer',
    input: (f) => ({
      clusterId: f.clusterId,
      propertyId: f.propertyId,
      year: 2026,
      amount: '900.00',
      facts: ['replaced'],
    }),
  },
  set_tax_days: {
    role: 'manager',
    input: (f) => ({ propertyId: f.propertyId, year: 2026, daysRented: 300 }),
  },
  summarize_expenses: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId, year: 2026 }) },
  list_bills: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId }) },
  create_bill: {
    role: 'manager',
    input: (f) => ({ propertyId: f.propertyId, title: 'HOA dues', category: 'other', dueOn: '2027-01-15' }),
  },
  update_bill: { role: 'manager', input: (f) => ({ billId: f.billId, amount: '11.00' }) },
  pay_bill: { role: 'manager', input: (f) => ({ billId: f.billId, paidOn: '2026-12-23' }) },
  delete_bill: { role: 'manager', input: (f) => ({ billId: f.billId }) },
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
];
const PERSON_ONLY = [
  'accept_invitation',
  'connect_backup',
  'decide_approval',
  'decide_drafts',
  'delete_account',
  'disconnect_agent',
  'disconnect_backup',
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
    units: [{ name: 'A' }],
  });
  const owner = await call('create_owner', { clusterId, name: 'Fixture LLC', kind: 'llc' });
  const expense = await call('create_expense', {
    clusterId,
    propertyId: property.id,
    spentOn: '2026-04-01',
    amount: '25.00',
    category: 'repairs',
    name: 'Handyman',
  });
  const [name] = await call('list_expense_names', { clusterId });
  const invitation = await call('invite_member', { clusterId, email: 'pending@example.com', role: 'viewer' });
  const bill = await call('create_bill', {
    propertyId: property.id,
    title: 'Insurance',
    category: 'insurance',
    amount: '1910.00',
    dueOn: '2027-01-10',
  });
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
    nameId: name.id,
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
