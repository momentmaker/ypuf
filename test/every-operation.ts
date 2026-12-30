import { env } from 'cloudflare:workers';
import { PAPER_TERMS_VERSION } from '../src/shared/papers/index.ts';
import type { Role } from '../src/shared/roles.ts';
import { CONSENT_VERSION } from '../src/shared/signing.ts';
import { apply, openForAll } from './applicants.ts';
import { JPEG } from './samples.ts';
import {
  addMember,
  asAgent,
  asPerson,
  createUser,
  leaseInput,
  NOW,
  propertyInput,
  sendFile,
  type TestUser,
} from './support.ts';
import { CREEK_HOUSE } from './taxes/homes.ts';

/** One of everything, in one cluster. */
export interface Fixture {
  clusterId: string;
  propertyId: string;
  ownerId: string;
  expenseId: string;
  fileId: string;
  photoId: string;
  deletedFileId: string;
  equipmentId: string;
  invitationId: string;
  approvalId: string;
  billId: string;
  /** Its last three were paid on their day, so ypuf offers to write it down. */
  offeredBillId: string;
  paidBillId: string;
  /** A store whose receipts file themselves. */
  habitId: string;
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
  noticeId: string;
  /** On the sign in the yard. */
  adId: string;
  /** Waits for an answer. */
  applicationId: string;
  applicantId: string;
  leaseId: string;
  /** The tenants moved out. */
  pastLeaseId: string;
  /** In time for a new rent. */
  endingLeaseId: string;
  ownPaperId: string;
  /** Not one of the owner's papers yet. */
  pdfId: string;
  /** Nobody has signed it yet. */
  signingId: string;
  /** The walk-through, with one photo. */
  walkId: string;
  roomPhotoId: string;
  tenantSignerId: string;
  /** The tenants have signed this one. */
  readySigningId: string;
  landlordSignerId: string;
  entryId: string;
  messageId: string;
  lineIds: string[];
  nameId: string;
  /** Something that an agent did. */
  aiChangeId: string;
  bystander: TestUser;
}

export interface Rule {
  role: Role;
  input: (fixture: Fixture) => Record<string, unknown>;
}

/** Who may do each thing in a cluster, and what it takes. */
export const CLUSTER_RULES: Record<string, Rule> = {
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
  set_message_rules: { role: 'admin', input: (f) => ({ clusterId: f.clusterId, warnsOfFreeze: true }) },
  get_habits: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId }) },
  set_store_habit: {
    role: 'manager',
    input: (f) => ({ clusterId: f.clusterId, habitId: f.habitId, isOn: false }),
  },
  answer_offer: {
    role: 'manager',
    input: (f) => ({ clusterId: f.clusterId, offerId: f.offeredBillId, isYes: true }),
  },
  take_back_bill: { role: 'manager', input: (f) => ({ billId: f.paidBillId }) },
  take_back_answer: {
    role: 'manager',
    input: (f) => ({ clusterId: f.clusterId, habitId: f.habitId }),
  },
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
  answer_tax_question: {
    role: 'manager',
    input: (f) => ({ clusterId: f.clusterId, year: 2026, questionId: 'mileage', isFine: true }),
  },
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
  get_earnings: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId, year: 2026 }) },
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
  list_equipment: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId }) },
  create_equipment: { role: 'manager', input: (f) => ({ propertyId: f.propertyId, kind: 'refrigerator' }) },
  update_equipment: { role: 'manager', input: (f) => ({ equipmentId: f.equipmentId, brand: 'Everwarm' }) },
  delete_equipment: { role: 'manager', input: (f) => ({ equipmentId: f.equipmentId }) },
  read_label: { role: 'manager', input: (f) => ({ fileId: f.photoId }) },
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
  compare_rent: { role: 'viewer', input: (f) => ({ leaseId: f.leaseId }) },
  look_up_rents: { role: 'manager', input: (f) => ({ leaseId: f.endingLeaseId }) },
  send_for_signing: {
    role: 'manager',
    input: (f) => ({ clusterId: f.clusterId, ...petAgreement(f.leaseId) }),
  },
  list_signings: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId }) },
  get_signing: { role: 'viewer', input: (f) => ({ signingId: f.signingId }) },
  read_signing_photo: {
    role: 'viewer',
    input: (f) => ({ signingId: f.walkId, photoId: f.roomPhotoId }),
  },
  sign_paper: {
    role: 'manager',
    input: (f) => ({
      signingId: f.readySigningId,
      signerId: f.landlordSignerId,
      name: 'Admin',
      consentVersion: CONSENT_VERSION,
    }),
  },
  send_signing_again: {
    role: 'manager',
    input: (f) => ({ signingId: f.signingId, signerId: f.tenantSignerId }),
  },
  take_back_signing: { role: 'manager', input: (f) => ({ signingId: f.signingId }) },
  list_own_papers: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId }) },
  get_own_paper: { role: 'viewer', input: (f) => ({ ownPaperId: f.ownPaperId }) },
  add_own_paper: {
    role: 'manager',
    input: (f) => ({ clusterId: f.clusterId, fileId: f.pdfId, name: 'Pool rules' }),
  },
  save_own_paper: { role: 'manager', input: (f) => ({ ownPaperId: f.ownPaperId, boxes: [] }) },
  delete_own_paper: { role: 'manager', input: (f) => ({ ownPaperId: f.ownPaperId }) },
  send_own_paper: {
    role: 'manager',
    input: (f) => ({
      clusterId: f.clusterId,
      ownPaperId: f.ownPaperId,
      leaseId: f.leaseId,
      answers: { landlords: 'Sam Rivera' },
      emails: petAgreement(f.leaseId).emails,
    }),
  },
  save_usual_answers: {
    role: 'manager',
    input: (f) => ({ clusterId: f.clusterId, paper: 'lease', answers: { smoking: 'outside' } }),
  },
  write_paper: {
    role: 'viewer',
    input: (f) => ({ clusterId: f.clusterId, paper: 'lease', leaseId: f.leaseId }),
  },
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
  send_walk_through: {
    role: 'manager',
    input: (f) => ({ leaseId: f.leaseId }),
  },
  check_move_in: {
    role: 'manager',
    input: (f) => ({ leaseId: f.leaseId, what: 'alarms', on: '2026-10-01' }),
  },
  create_upload: {
    role: 'manager',
    input: (f) => ({ clusterId: f.clusterId, kind: 'receipt', name: 'r.jpg', expenseId: f.expenseId }),
  },
  list_files: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId }) },
  read_file: { role: 'viewer', input: (f) => ({ fileId: f.fileId }) },
  list_ai_changes: { role: 'viewer', input: (f) => ({ clusterId: f.clusterId }) },
  undo_changes: { role: 'manager', input: (f) => ({ clusterId: f.clusterId, changeIds: [f.aiChangeId] }) },
  read_receipt: { role: 'manager', input: (f) => ({ fileId: f.fileId }) },
  update_file: { role: 'manager', input: (f) => ({ fileId: f.fileId, propertyId: f.propertyId }) },
  delete_file: { role: 'manager', input: (f) => ({ fileId: f.fileId }) },
  list_deleted_files: { role: 'manager', input: (f) => ({ clusterId: f.clusterId }) },
  read_deleted_file: { role: 'manager', input: (f) => ({ fileId: f.deletedFileId }) },
  put_back_files: {
    role: 'manager',
    input: (f) => ({ clusterId: f.clusterId, fileIds: [f.deletedFileId] }),
  },
  delete_files_for_good: {
    role: 'manager',
    input: (f) => ({ clusterId: f.clusterId, fileIds: [f.deletedFileId] }),
  },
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
  get_proof: { role: 'viewer', input: (f) => ({ leaseId: f.leaseId }) },
  record_notice: {
    role: 'manager',
    input: (f) => ({
      leaseId: f.leaseId,
      kind: 'vacate',
      givenOn: '2026-12-20',
      how: 'hand',
      answers: { why: 'ended', what: '', receivedOn: '2026-12-20', days: '3', contact: '' },
    }),
  },
  update_notice: { role: 'manager', input: (f) => ({ noticeId: f.noticeId, details: 'To Dana' }) },
  delete_notice: { role: 'manager', input: (f) => ({ noticeId: f.noticeId }) },
  take_applications: { role: 'manager', input: (f) => ({ listingId: f.adId, isOn: false }) },
  list_applications: { role: 'manager', input: (f) => ({ clusterId: f.clusterId }) },
  get_application: { role: 'manager', input: (f) => ({ applicationId: f.applicationId }) },
  check_applicant: {
    role: 'manager',
    input: (f) => ({ applicantId: f.applicantId, what: 'id', on: '2026-12-23' }),
  },
  answer_application: { role: 'manager', input: (f) => ({ applicationId: f.applicationId, answer: 'yes' }) },
  delete_application: { role: 'manager', input: (f) => ({ applicationId: f.applicationId }) },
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

const petAgreement = (leaseId: string) => ({
  paper: 'pets',
  leaseId,
  answers: { pets: 'A small dog', petDeposit: '0', petFee: '0', petRent: '25' },
  emails: { 'Dana Ruiz': 'dana@example.com' },
});

async function payOnItsDay(
  call: ReturnType<typeof asPerson>,
  propertyId: string,
): Promise<{ paidBillId: string; offeredBillId: string }> {
  const monthly = { propertyId, title: 'Yard service', category: 'cleaning_maintenance', amount: '90.00' };
  let paidBillId = '';
  let { id: billId } = await call('create_bill', { ...monthly, dueOn: '2026-10-08', everyMonths: 1 });
  for (const paidOn of ['2026-10-08', '2026-11-08', '2026-12-08']) {
    paidBillId = billId;
    billId = (await call('pay_bill', { billId, paidOn })).nextBillId;
  }
  return { paidBillId, offeredBillId: billId };
}

/** Answered a while ago, because ypuf offers nothing on the day of an answer. */
async function fileFrom(clusterId: string, propertyId: string): Promise<string> {
  const habitId = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO habits (id, cluster_id, about, is_on, store, category, property_id, created_at, updated_at)
     VALUES (?1, ?2, 'store hill country paint', 1, 'Hill Country Paint', 'repairs', ?3, ?4, ?4)`,
  )
    .bind(habitId, clusterId, propertyId, '2026-12-01T18:00:00.000Z')
    .run();
  return habitId;
}

export async function buildFixture(member: { user: TestUser; role: Role } | null): Promise<Fixture> {
  const admin = await createUser('Admin');
  const bystander = await createUser('Bystander');
  const { clusterId } = admin;
  await addMember(clusterId, bystander, 'viewer');
  if (member) {
    await addMember(clusterId, member.user, member.role);
    await asPerson(member.user)('set_receipt_reading', { isOn: true });
    await asPerson(member.user)('agree_to_papers', { version: PAPER_TERMS_VERSION });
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
  const { paidBillId, offeredBillId } = await payOnItsDay(call, property.id);
  const habitId = await fileFrom(clusterId, property.id);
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
  const photoLink = await call('create_upload', {
    clusterId,
    propertyId: property.id,
    kind: 'photo',
    name: 'label.jpg',
  });
  const photo = await sendFile(photoLink.uploadUrl, JPEG);
  const oldLink = await call('create_upload', { clusterId, kind: 'photo', name: 'blurry.jpg' });
  const deletedFile = await sendFile(oldLink.uploadUrl, JPEG);
  await call('delete_file', { fileId: deletedFile.id });
  const heater = await call('create_equipment', {
    propertyId: property.id,
    kind: 'water_heater',
    photoId: photo.id,
  });
  const tenants = [{ name: 'Dana Ruiz', email: 'dana@example.com', phone: '(512) 555-0147' }];
  const lease = await call('create_lease', leaseInput(property.id, { tenants }));
  await call('note_condition', { leaseId: lease.id, moment: 'in', room: 'Garage', note: 'Swept' });
  const pastLease = await call('create_lease', leaseInput(property.id));
  const endingLease = await call('create_lease', leaseInput(property.id, { endsOn: '2027-02-28' }));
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
  await call('agree_to_papers', { version: PAPER_TERMS_VERSION });
  const notice = await call('record_notice', {
    leaseId: lease.id,
    kind: 'other',
    givenOn: '2026-12-10',
    how: 'mail',
  });
  const ad = await call('create_listing', {
    propertyId: property.id,
    unitId: units[1].id,
    rent: '1400.00',
    availableOn: '2027-02-01',
    contact: 'Text me',
  });
  const address = '100 Test Creek Dr, Unit B, Round Rock, TX 78664';
  const seen = { address, rent: '1400.00', deposit: null, landlord: admin.name };
  await apply(await openForAll(call, clusterId, ad.id), ad.id, 'Jordan Lee', { seen });
  const [application] = await call('list_applications', { clusterId });
  const forRoom = { clusterId, kind: 'photo', name: 'Garage.jpg', moment: 'in', room: 'Garage' };
  const { uploadUrl: roomUrl } = await call('create_upload', { ...forRoom, leaseId: lease.id });
  const roomPhoto = await sendFile(roomUrl, JPEG);
  const walk = await call('send_walk_through', { leaseId: lease.id });
  const sendPets = () => call('send_for_signing', { clusterId, ...petAgreement(lease.id) });
  const [signing, ready] = [await sendPets(), await sendPets()];
  await env.DB.prepare("UPDATE signers SET signed_at = ? WHERE signing_id = ? AND role = 'Tenant'")
    .bind(NOW.toISOString(), ready.id)
    .run();
  const [tenantSigner] = (await call('get_signing', { signingId: signing.id })).signers;
  const [, landlordSigner] = (await call('get_signing', { signingId: ready.id })).signers;
  const addPdf = async (name: string) => {
    const { uploadUrl } = await call('create_upload', { clusterId, kind: 'document', name });
    return sendFile(uploadUrl, new TextEncoder().encode('%PDF-1.7'));
  };
  const [ownPdf, otherPdf] = [await addPdf('lease.pdf'), await addPdf('pool.pdf')];
  const ownPaper = await call('add_own_paper', { clusterId, fileId: ownPdf.id, name: 'My lease' });
  await call('draft_records', {
    clusterId,
    expenses: [{ source: 'row 2', spentOn: '2026-04-02', amount: '26.00', category: 'repairs' }],
  });
  const drafts = await call('list_drafts', { clusterId });
  await asAgent(admin)('create_vendor', { clusterId, name: 'Added by Claude' });
  const [aiChange] = await call('list_ai_changes', { clusterId });
  return {
    clusterId,
    propertyId: property.id,
    ownerId: owner.id,
    expenseId: expense.id,
    fileId: file.id,
    photoId: photo.id,
    deletedFileId: deletedFile.id,
    equipmentId: heater.id,
    invitationId: invitation.id,
    approvalId: parked.approvalId,
    offeredBillId,
    paidBillId,
    habitId,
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
    noticeId: notice.id,
    adId: ad.id,
    applicationId: application.id,
    applicantId: application.applicants[0].id,
    leaseId: lease.id,
    pastLeaseId: pastLease.id,
    endingLeaseId: endingLease.id,
    signingId: signing.id,
    walkId: walk.id,
    roomPhotoId: roomPhoto.id,
    ownPaperId: ownPaper.id,
    pdfId: otherPdf.id,
    tenantSignerId: tenantSigner.id,
    readySigningId: ready.id,
    landlordSignerId: landlordSigner.id,
    entryId: entry.id,
    messageId: note.id,
    lineIds,
    nameId: name.id,
    aiChangeId: aiChange.id,
    bystander,
  };
}
