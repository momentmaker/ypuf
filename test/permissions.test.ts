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
  leaseInput,
  propertyInput,
  sendFile,
  type TestUser,
} from './support.ts';
import { CREEK_HOUSE, seedCounty } from './taxes/homes.ts';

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
  protestId: string;
  otherUnitId: string;
  repairId: string;
  doneRepairId: string;
  vendorId: string;
  stickerId: string;
  listingId: string;
  postId: string;
  leaseId: string;
  /** The tenants moved out. */
  pastLeaseId: string;
  entryId: string;
  messageId: string;
  lineIds: string[];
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
  get_house_rules: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId }) },
  preview_messages: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId, reminderDays: 3 }) },
  set_house_rules: {
    role: 'admin',
    input: (f) => ({ clusterId: f.clusterId, reminderDays: 5, repairs: null, notes: null }),
  },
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
  get_tax_pack: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId, year: 2026 }) },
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
  compare_bills: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId }) },
  list_bills: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId }) },
  create_bill: {
    role: 'manager',
    input: (f) => ({ propertyId: f.propertyId, title: 'HOA dues', category: 'other', dueOn: '2027-01-15' }),
  },
  update_bill: { role: 'manager', input: (f) => ({ billId: f.billId, amount: '11.00' }) },
  pay_bill: { role: 'manager', input: (f) => ({ billId: f.billId, paidOn: '2026-12-23' }) },
  delete_bill: { role: 'manager', input: (f) => ({ billId: f.billId }) },
  list_tax_cases: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId }) },
  get_tax_case: { role: 'viewer', input: (f) => ({ propertyId: f.propertyId }) },
  get_protest_packet: { role: 'viewer', input: (f) => ({ propertyId: f.propertyId }) },
  find_county_record: { role: 'viewer', input: (f) => ({ propertyId: f.propertyId }) },
  link_county_record: {
    role: 'manager',
    input: (f) => ({
      propertyId: f.propertyId,
      record: { county: 'williamson', account: CREEK_HOUSE.account },
    }),
  },
  set_tax_rate: { role: 'manager', input: (f) => ({ propertyId: f.propertyId, taxRate: 1.98 }) },
  set_tax_payer: { role: 'manager', input: (f) => ({ propertyId: f.propertyId, lenderPays: true }) },
  start_protest: { role: 'manager', input: (f) => ({ propertyId: f.propertyId, taxYear: 2030 }) },
  update_protest: { role: 'manager', input: (f) => ({ protestId: f.protestId, status: 'filed' }) },
  list_repairs: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId }) },
  get_repair: { role: 'viewer', input: (f) => ({ repairId: f.repairId }) },
  create_repair: { role: 'manager', input: (f) => ({ propertyId: f.propertyId, title: 'Door sticks' }) },
  update_repair: { role: 'manager', input: (f) => ({ repairId: f.repairId, urgency: 'low' }) },
  schedule_repair: { role: 'manager', input: (f) => ({ repairId: f.repairId, scheduledOn: '2026-12-28' }) },
  book_repair: {
    role: 'manager',
    input: (f) => ({
      repairId: f.repairId,
      vendorId: f.vendorId,
      scheduledOn: '2026-12-28',
      quote: '180.00',
    }),
  },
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
  set_how_to_pay: { role: 'manager', input: (f) => ({ stickerId: f.stickerId, howToPay: 'Zelle' }) },
  list_leases: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId }) },
  get_lease: { role: 'viewer', input: (f) => ({ leaseId: f.leaseId }) },
  create_lease: { role: 'manager', input: (f) => leaseInput(f.propertyId) },
  update_lease: { role: 'manager', input: (f) => ({ leaseId: f.leaseId, rekeyedOn: '2026-10-02' }) },
  renew_lease: {
    role: 'manager',
    input: (f) => ({ leaseId: f.leaseId, startsOn: '2027-10-01', endsOn: '2028-09-30' }),
  },
  end_lease: { role: 'manager', input: (f) => ({ leaseId: f.leaseId, movedOutOn: '2026-12-20' }) },
  settle_deposit: { role: 'manager', input: (f) => ({ leaseId: f.pastLeaseId, settledOn: '2026-12-22' }) },
  delete_lease: { role: 'admin', input: (f) => ({ leaseId: f.leaseId }) },
  record_payment: {
    role: 'manager',
    input: (f) => ({ leaseId: f.leaseId, paidOn: '2026-12-22', amount: '1850.00' }),
  },
  add_charge: {
    role: 'manager',
    input: (f) => ({
      leaseId: f.leaseId,
      kind: 'charge',
      on: '2026-12-22',
      amount: '60.00',
      note: 'Lost key',
    }),
  },
  delete_rent_entry: { role: 'manager', input: (f) => ({ entryId: f.entryId }) },
  summarize_rent: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId, year: 2026 }) },
  import_bank_lines: {
    role: 'manager',
    input: (f) => ({
      clusterId: f.clusterId,
      lines: [{ postedOn: '2026-12-02', description: 'ZELLE FROM DANA RUIZ', amount: '1850.00' }],
    }),
  },
  list_bank_lines: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId }) },
  settle_bank_lines: {
    role: 'manager',
    input: (f) => ({ clusterId: f.clusterId, decisions: [{ lineId: f.lineIds[0], as: 'ignore' }] }),
  },
  reopen_bank_lines: {
    role: 'manager',
    input: (f) => ({ clusterId: f.clusterId, lineIds: [f.lineIds[1]] }),
  },
  draft_message: {
    role: 'manager',
    input: (f) => ({ leaseId: f.leaseId, subject: 'Hi', body: 'Hello Dana' }),
  },
  draft_usual_message: {
    role: 'manager',
    input: (f) => ({ leaseId: f.leaseId, about: { kind: 'late_rent' } }),
  },
  update_message: { role: 'manager', input: (f) => ({ messageId: f.messageId, subject: 'Hello' }) },
  text_message: { role: 'manager', input: (f) => ({ messageId: f.messageId }) },
  send_message: { role: 'manager', input: (f) => ({ messageId: f.messageId }) },
  mark_message_sent: { role: 'manager', input: (f) => ({ messageId: f.messageId }) },
  delete_message: { role: 'manager', input: (f) => ({ messageId: f.messageId }) },
  note_condition: {
    role: 'manager',
    input: (f) => ({ leaseId: f.leaseId, moment: 'in', room: 'Kitchen', note: 'Clean, no marks' }),
  },
  create_upload: {
    role: 'manager',
    input: (f) => ({ clusterId: f.clusterId, kind: 'receipt', name: 'r.jpg', expenseId: f.expenseId }),
  },
  list_files: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId }) },
  read_file: { role: 'viewer', input: (f) => ({ fileId: f.fileId }) },
  read_receipt: { role: 'manager', input: (f) => ({ fileId: f.fileId }) },
  update_file: { role: 'manager', input: (f) => ({ fileId: f.fileId, propertyId: f.propertyId }) },
  delete_file: { role: 'manager', input: (f) => ({ fileId: f.fileId }) },
  list_approvals: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId }) },
  get_approval: { role: 'viewer', input: (f) => ({ approvalId: f.approvalId }) },
  decide_approval: { role: 'manager', input: (f) => ({ approvalId: f.approvalId, approve: false }) },
  get_inbox: { role: 'manager', input: (f) => ({ clusterId: f.clusterId }) },
  replace_inbox: { role: 'manager', input: (f) => ({ clusterId: f.clusterId }) },
  turn_off_inbox: { role: 'manager', input: (f) => ({ clusterId: f.clusterId }) },
  list_listings: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId }) },
  get_listing: { role: 'viewer', input: (f) => ({ listingId: f.listingId }) },
  create_listing: { role: 'manager', input: (f) => ({ propertyId: f.propertyId, unitId: f.unitId }) },
  update_listing: { role: 'manager', input: (f) => ({ listingId: f.listingId, rent: '1900.00' }) },
  delete_listing: { role: 'manager', input: (f) => ({ listingId: f.listingId }) },
  record_listing_post: {
    role: 'manager',
    input: (f) => ({ listingId: f.listingId, site: 'Zillow', postedOn: '2026-12-23' }),
  },
  update_listing_post: { role: 'manager', input: (f) => ({ postId: f.postId, takenDownOn: '2026-12-23' }) },
  get_posting_package: { role: 'viewer', input: (f) => ({ listingId: f.listingId }) },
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
  'search',
  'get_account',
  'get_home',
  'get_report',
  'get_year',
  'get_weather',
  'set_report_email',
  'create_cluster',
  'accept_invitation',
  'export_everything',
  'list_agents',
  'set_language',
  'create_agent_login',
  'disconnect_agent',
  'delete_account',
  'get_backup',
  'connect_backup',
  'run_backup',
  'disconnect_backup',
  'look_at_backup',
  'restore_backup',
  'list_files_to_come',
  'forget_files_to_come',
  'get_receipt_reading',
  'set_receipt_reading',
  'look_up_address',
  'look_up_price',
  'set_price_sharing',
  'list_playbooks',
  'check_wording',
];
const PERSON_ONLY = [
  'accept_invitation',
  'connect_backup',
  'create_agent_login',
  'decide_approval',
  'decide_drafts',
  'delete_account',
  'disconnect_agent',
  'disconnect_backup',
  'forget_files_to_come',
  'get_receipt_reading',
  'list_files_to_come',
  'look_at_backup',
  'read_receipt',
  'restore_backup',
  'set_house_rules',
  'set_price_sharing',
  'set_receipt_reading',
];

async function buildFixture(member: { user: TestUser; role: Role } | null): Promise<Fixture> {
  const admin = await createUser('Admin');
  const bystander = await createUser('Bystander');
  const { clusterId } = admin;
  await addMember(clusterId, bystander, 'viewer');
  if (member) {
    await addMember(clusterId, member.user, member.role);
    await asPerson(member.user)('set_receipt_reading', { isOn: true });
  }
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
  const protest = await call('start_protest', { propertyId: property.id });
  const vendor = await call('create_vendor', { clusterId, name: 'Fixture Plumbing' });
  const repair = await call('create_repair', { propertyId: property.id, title: 'Sink leaks' });
  const doneRepair = await call('create_repair', { propertyId: property.id, title: 'Loose knob' });
  await call('finish_repair', { repairId: doneRepair.id, doneOn: '2026-12-20' });
  const sticker = await call('create_sticker', { propertyId: property.id, unitId: units[0].id });
  await call('replace_inbox', { clusterId });
  const listing = await call('create_listing', { propertyId: property.id, rent: '1850.00' });
  const post = await call('record_listing_post', {
    listingId: listing.id,
    site: 'Nextdoor',
    postedOn: '2026-12-20',
  });
  const link = await call('create_upload', { clusterId, kind: 'receipt', name: 'r.jpg' });
  const file = await sendFile(link.uploadUrl, JPEG);
  const tenants = [{ name: 'Dana Ruiz', email: 'dana@example.com', phone: '(512) 555-0147' }];
  const lease = await call('create_lease', leaseInput(property.id, { tenants }));
  const pastLease = await call('create_lease', leaseInput(property.id));
  await call('end_lease', { leaseId: pastLease.id, movedOutOn: '2026-12-01' });
  const entry = await call('record_payment', { leaseId: lease.id, paidOn: '2026-10-01', amount: '1850.00' });
  const note = await call('draft_message', { leaseId: lease.id, subject: 'Rent', body: 'Hi Dana' });
  await call('import_bank_lines', {
    clusterId,
    lines: [
      { postedOn: '2026-11-02', description: 'COFFEE SHOP', amount: '-6.10' },
      { postedOn: '2026-11-01', description: 'GAS STATION', amount: '-40.00' },
    ],
  });
  const bank = await call('list_bank_lines', { clusterId });
  const lineIds = bank.lines.map((line: { id: string }) => line.id);
  await call('settle_bank_lines', { clusterId, decisions: [{ lineId: lineIds[1], as: 'ignore' }] });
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
    protestId: protest.id,
    otherUnitId: units[1].id,
    repairId: repair.id,
    doneRepairId: doneRepair.id,
    vendorId: vendor.id,
    stickerId: sticker.id,
    listingId: listing.id,
    postId: post.id,
    leaseId: lease.id,
    pastLeaseId: pastLease.id,
    entryId: entry.id,
    messageId: note.id,
    lineIds,
    nameId: name.id,
    bystander,
  };
}

describe('permissions', () => {
  beforeAll(() => seedCounty());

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
