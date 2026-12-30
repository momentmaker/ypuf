import { z } from 'zod';
import { APPLICANT_CHECKS } from '../../shared/applying.ts';
import { CATEGORY_IDS } from '../../shared/categories.ts';
import { EQUIPMENT_KIND_IDS, MADE_ON } from '../../shared/equipment.ts';
import { NOTICE_KINDS, NOTICE_WAYS } from '../../shared/notices.ts';
import { PAPER_IDS } from '../../shared/papers/paper.ts';
import { JOB_IDS } from '../../shared/repairs.ts';
import { SIGNED_PAPERS } from '../../shared/signing.ts';
import type { CLUSTER_TABLES } from '../export.ts';
import { FILE_TYPES } from '../files.ts';
import { house, id, price, webAddress } from '../operations/fields.ts';
import { moveInTicks } from '../operations/move-in.ts';
import type { Row } from '../operations/sql.ts';
import { boxesInput, marksInput } from '../own-boxes.ts';

/** Invitations and approvals were for that moment. Bringing them back could let someone in, or do something twice. */
export const IS_LEFT_OUT = ['invitations', 'approvals'] as const;

export type TableName = Exclude<(typeof CLUSTER_TABLES)[number], (typeof IS_LEFT_OUT)[number]>;

export interface Table {
  /** What each column may hold. A backup is a file that anyone can edit, so nothing in it is taken on trust. */
  columns: z.ZodObject;
  /** Columns with the id of something that this row goes away with, and its table. */
  partOf?: Record<string, TableName>;
  /** Columns with the id of something that this row can do without, and its table. */
  pointsTo?: Record<string, TableName>;
  /** Columns with the id of a person. */
  people?: string[];
  /** For a column that came later and started out with something that depends on the row. */
  fillIn?: (row: Row) => Row;
}

/** Older backups don't have the columns that came later, so a new one needs a default, as in the database. */
const maybe = <Type extends z.ZodType>(type: Type) => type.nullable().default(null as never);

const text = z.string().max(100_000);
const maybeText = maybe(text);
/** It ends up in the headers of an email. */
const oneLine = text.regex(/^\P{Cc}*$/u);
const whole = z.number().int();
const maybeWhole = maybe(whole);
const maybeNumber = maybe(z.number());
const flag = z.literal([0, 1]);
const day = z.iso.date();
const maybeDay = maybe(day);
const moment = z.iso.datetime();
const maybeMoment = maybe(moment);
const maybeId = maybe(id);
const maybePerson = maybe(z.string().max(64));
const category = z.enum(CATEGORY_IDS);

function json(shape: z.ZodType) {
  return z
    .string()
    .max(2_000_000)
    .refine((value) => {
      try {
        return shape.safeParse(JSON.parse(value)).success;
      } catch {
        return false;
      }
    });
}

const tenants = json(
  z.array(z.object({ name: z.string(), email: z.string().nullish(), phone: z.string().nullish() })).min(1),
);
const deductions = json(z.array(z.object({ what: z.string(), cents: whole })));
const emails = json(z.array(z.string()));
const phones = json(z.array(z.object({ name: z.string(), phone: z.string() })));
const paper = z.object({ title: z.string(), blocks: z.array(z.object({ kind: z.string() })) });
const anyRecord = json(z.record(z.string(), z.unknown()));

const inCluster = { cluster_id: id };
const madeAndChanged = { created_at: moment, updated_at: moment };

/** Everything that can be put back. A row goes in after whatever it points to. */
export const TABLES: Record<TableName, Table> = {
  owners: {
    columns: z.strictObject({ id, ...inCluster, name: text, kind: text, created_at: moment }),
  },
  properties: {
    columns: z.strictObject({
      id,
      ...inCluster,
      account_id: maybePerson,
      street: text,
      city: text,
      state: z.string().regex(/^[A-Z]{2}$/),
      zip: text,
      county: maybeText,
      kind: text,
      building: maybeText,
      nickname: maybeText,
      bedrooms: maybeNumber,
      bathrooms: maybeNumber,
      square_feet: maybeWhole,
      year_built: maybeWhole,
      purchased_on: maybeDay,
      purchase_price_cents: maybeWhole,
      in_service_on: maybeDay,
      land_share_basis_points: maybeWhole,
      notes: maybeText,
      house_json: maybe(json(house)),
      ...madeAndChanged,
    }),
    people: ['account_id'],
  },
  units: {
    columns: z.strictObject({
      id,
      ...inCluster,
      property_id: id,
      name: text,
      bedrooms: maybeNumber,
      bathrooms: maybeNumber,
      square_feet: maybeWhole,
      position: whole,
    }),
    partOf: { property_id: 'properties' },
  },
  property_owners: {
    columns: z.strictObject({ ...inCluster, property_id: id, owner_id: id, share_basis_points: whole }),
    partOf: { property_id: 'properties', owner_id: 'owners' },
  },
  property_tax_years: {
    columns: z.strictObject({
      ...inCluster,
      property_id: id,
      year: whole,
      days_rented: maybeWhole,
      days_personal: maybeWhole,
    }),
    partOf: { property_id: 'properties' },
  },
  expense_names: {
    columns: z.strictObject({ id, ...inCluster, name: text, category, created_at: moment }),
  },
  expenses: {
    columns: z.strictObject({
      id,
      ...inCluster,
      property_id: maybeId,
      spent_on: day,
      amount_cents: whole,
      category,
      vendor: maybeText,
      description: maybeText,
      no_receipt: flag.default(0),
      name_id: maybeId,
      payment_id: maybeId,
      in_service_on: maybeDay,
      depreciates_as: maybeText,
      created_by: maybePerson,
      ...madeAndChanged,
    }),
    partOf: { property_id: 'properties' },
    pointsTo: { name_id: 'expense_names' },
    people: ['created_by'],
  },
  bills: {
    columns: z.strictObject({
      id,
      ...inCluster,
      property_id: maybeId,
      title: text,
      vendor: maybeText,
      category,
      amount_cents: maybeWhole,
      estimate_cents: maybeWhole,
      due_on: day,
      every_months: maybeWhole,
      due_day: maybeWhole,
      pays_itself: flag.default(0),
      loan_rate: maybeWhole,
      loan_balance_cents: maybeWhole,
      loan_escrow_cents: maybeWhole,
      previous_id: maybeId,
      expense_id: maybeId,
      ...madeAndChanged,
    }),
    partOf: { property_id: 'properties' },
    pointsTo: { expense_id: 'expenses', previous_id: 'bills' },
    fillIn: (row) => ({ ...row, due_day: row.due_day ?? Number(String(row.due_on).slice(8, 10)) }),
  },
  vendors: {
    columns: z.strictObject({
      id,
      ...inCluster,
      name: text,
      trade: maybeText,
      phone: maybeText,
      email: maybeText,
      notes: maybeText,
      ...madeAndChanged,
    }),
  },
  stickers: {
    columns: z.strictObject({
      id,
      ...inCluster,
      property_id: id,
      unit_id: maybeId,
      token: text,
      seal: maybeText,
      is_on: flag.default(1),
      water_shutoff: maybeText,
      breaker: maybeText,
      gas_shutoff: maybeText,
      emergency_phone: maybeText,
      emergency_notes: maybeText,
      trash_day: maybeText,
      trash_notes: maybeText,
      wifi_name: maybeText,
      wifi_password: maybeText,
      parking: maybeText,
      how_to_pay: maybeText,
      water_photo_id: maybeId,
      ...madeAndChanged,
    }),
    partOf: { property_id: 'properties', unit_id: 'units' },
    pointsTo: { water_photo_id: 'files' },
  },
  repairs: {
    columns: z.strictObject({
      id,
      ...inCluster,
      property_id: id,
      unit_id: maybeId,
      title: text,
      details: maybeText,
      job: maybe(z.enum(JOB_IDS)),
      urgency: text,
      vendor_id: maybeId,
      scheduled_on: maybeDay,
      arrival: maybeText,
      quote_cents: maybeWhole,
      done_on: maybeDay,
      expense_id: maybeId,
      reported_by: maybeText,
      reported_contact: maybeText,
      sticker_id: maybeId,
      is_unseen: flag.default(0),
      ...madeAndChanged,
    }),
    partOf: { property_id: 'properties' },
    pointsTo: { unit_id: 'units', vendor_id: 'vendors', expense_id: 'expenses', sticker_id: 'stickers' },
  },
  leases: {
    columns: z.strictObject({
      id,
      ...inCluster,
      property_id: id,
      unit_id: maybeId,
      tenants_json: tenants,
      starts_on: day,
      ends_on: maybeDay,
      rent_cents: whole,
      due_day: whole,
      count_from: day,
      grace_days: whole,
      first_rent_cents: maybeWhole,
      last_rent_cents: maybeWhole,
      deposit_cents: whole,
      renews_id: maybeId,
      rekeyed_on: maybeDay,
      moved_out_on: maybeDay,
      forwarding_address: maybeText,
      deposit_settled_on: maybeDay,
      deductions_json: deductions,
      move_in_json: json(moveInTicks).default('{}'),
      notes: maybeText,
      ...madeAndChanged,
    }),
    partOf: { property_id: 'properties' },
    pointsTo: { unit_id: 'units', renews_id: 'leases' },
  },
  rent_entries: {
    columns: z.strictObject({
      id,
      ...inCluster,
      lease_id: id,
      kind: text,
      happened_on: day,
      amount_cents: whole,
      note: maybeText,
      created_by: maybePerson,
      created_at: moment,
    }),
    partOf: { lease_id: 'leases' },
    people: ['created_by'],
  },
  bank_lines: {
    columns: z.strictObject({
      id,
      ...inCluster,
      posted_on: day,
      description: text,
      amount_cents: whole,
      occurrence: whole,
      rent_entry_id: maybeId,
      expense_id: maybeId,
      is_ignored: flag.default(0),
      created_at: moment,
    }),
    pointsTo: { rent_entry_id: 'rent_entries', expense_id: 'expenses' },
  },
  messages: {
    columns: z.strictObject({
      id,
      ...inCluster,
      lease_id: id,
      subject: oneLine,
      body: text,
      to_json: emails,
      phones_json: phones.default('[]'),
      is_text: flag.default(0),
      about_freeze: maybeText,
      agent_name: maybeText,
      created_at: moment,
      sent_at: maybeMoment,
      sent_by: maybeText,
    }),
    partOf: { lease_id: 'leases' },
  },
  notices: {
    columns: z.strictObject({
      id,
      ...inCluster,
      lease_id: id,
      kind: z.enum(NOTICE_KINDS),
      title: oneLine,
      paper_json: maybe(json(paper)),
      leave_by: maybeDay,
      open_days: maybeWhole,
      given_on: day,
      given_at: maybeText,
      how: z.enum(NOTICE_WAYS),
      details: maybeText,
      given_by: maybeText,
      files_json: json(z.array(id)).default('[]'),
      ...madeAndChanged,
    }),
    partOf: { lease_id: 'leases' },
  },
  condition_notes: {
    columns: z.strictObject({
      ...inCluster,
      lease_id: id,
      moment: text,
      room: text,
      note: text,
      updated_at: moment,
    }),
    partOf: { lease_id: 'leases' },
  },
  tax_settings: {
    columns: z.strictObject({
      ...inCluster,
      property_id: id,
      county: maybeText,
      county_account: maybeText,
      tax_rate: maybeNumber,
      lender_pays: flag.default(0),
      billed_year: maybeWhole,
      updated_at: moment,
    }),
    partOf: { property_id: 'properties' },
  },
  usual_answers: {
    columns: z.strictObject({
      ...inCluster,
      paper: z.enum(PAPER_IDS),
      answers_json: json(z.record(z.string(), z.string())),
      updated_at: moment,
    }),
  },
  protests: {
    columns: z.strictObject({
      id,
      ...inCluster,
      property_id: id,
      tax_year: whole,
      status: text,
      notice_date: maybeDay,
      notice_value_cents: maybeWhole,
      opinion_value_cents: maybeWhole,
      filed_on: maybeDay,
      hearing_at: maybe(z.iso.datetime({ local: true })),
      result_value_cents: maybeWhole,
      notes: maybeText,
      ...madeAndChanged,
    }),
    partOf: { property_id: 'properties' },
  },
  files: {
    columns: z.strictObject({
      id,
      ...inCluster,
      account_id: maybePerson,
      property_id: maybeId,
      expense_id: maybeId,
      repair_id: maybeId,
      lease_id: maybeId,
      moment: maybeText,
      room: maybeText,
      kind: text,
      name: text,
      path: text,
      /**
       * Only for a file of an even earlier backup, when it hadn't come yet. It's that backup's folder in the bucket,
       * or null for a download.
       */
      folder: text.nullable().optional(),
      content_type: z.enum(Object.keys(FILE_TYPES)),
      size_bytes: whole.positive(),
      emailed_by: maybeText,
      taken_on: maybeDay,
      created_at: moment,
    }),
    partOf: { property_id: 'properties', expense_id: 'expenses', repair_id: 'repairs' },
    pointsTo: { lease_id: 'leases' },
    people: ['account_id'],
  },
  equipment: {
    columns: z.strictObject({
      id,
      ...inCluster,
      property_id: id,
      unit_id: maybeId,
      kind: z.enum(EQUIPMENT_KIND_IDS),
      name: maybeText,
      brand: maybeText,
      model: maybeText,
      serial: maybeText,
      made_on: maybe(z.string().regex(MADE_ON)),
      installed_on: maybeDay,
      warranty_until: maybeDay,
      is_warranty_seen: flag.default(0),
      notes: maybeText,
      photo_id: maybeId,
      ...madeAndChanged,
    }),
    partOf: { property_id: 'properties' },
    pointsTo: { unit_id: 'units', photo_id: 'files' },
  },
  own_papers: {
    columns: z.strictObject({
      id,
      ...inCluster,
      name: oneLine,
      file_id: maybeId,
      boxes_json: json(boxesInput),
      ...madeAndChanged,
    }),
    pointsTo: { file_id: 'files' },
  },
  signings: {
    columns: z.strictObject({
      id,
      ...inCluster,
      property_id: id,
      lease_id: maybeId,
      paper: z.enum(SIGNED_PAPERS),
      title: oneLine,
      paper_json: json(paper),
      terms_json: maybe(json(z.object({}))),
      status: z.enum(['out', 'done', 'declined', 'taken_back']),
      created_by: maybePerson,
      created_at: moment,
      expires_at: moment,
      landlords_told_at: maybeMoment,
      done_at: maybeMoment,
      file_id: maybeId,
      sent_file_id: maybeId,
      marks_json: maybe(json(marksInput)),
      is_copy_due: flag.default(0),
      // It becomes part of a web address.
      booklet: maybe(z.string().regex(/^\d{4}-\d{2}$/)),
    }),
    partOf: { property_id: 'properties' },
    pointsTo: { lease_id: 'leases', file_id: 'files', sent_file_id: 'files' },
    people: ['created_by'],
    // Anyone can edit a backup, so ypuf never finishes a paper from one, or sends it to somebody.
    fillIn: (row) => ({
      ...row,
      status: row.status === 'out' ? 'taken_back' : (row.status ?? null),
      is_copy_due: 0,
    }),
  },
  signers: {
    columns: z.strictObject({
      id,
      signing_id: id,
      ...inCluster,
      position: whole,
      role: z.enum(['Tenant', 'Landlord']),
      name: oneLine,
      email: maybe(oneLine),
      token_hash: maybeText,
      signed_at: maybeMoment,
      typed_name: maybeText,
      strokes_json: maybe(json(z.array(z.array(z.number())))),
      consent_version: maybeText,
      ip: maybeText,
      browser: maybeText,
      declined_at: maybeMoment,
      reason: maybeText,
      note: maybeText,
      is_copy_due: flag.default(0),
      asked_at: maybeMoment,
      reminded_at: maybeMoment,
      reminder_hash: maybeText,
      new_address: maybeText,
    }),
    partOf: { signing_id: 'signings' },
    // Nobody's link comes back.
    fillIn: (row) => ({ ...row, token_hash: null, reminder_hash: null, is_copy_due: 0 }),
  },
  listings: {
    columns: z.strictObject({
      id,
      ...inCluster,
      property_id: id,
      unit_id: maybeId,
      status: text,
      headline: maybeText,
      description: maybeText,
      rent_cents: maybeWhole,
      deposit_cents: maybeWhole,
      available_on: maybeDay,
      is_guess: flag.default(0),
      is_open: flag.default(0),
      rules_json: maybe(json(z.record(z.string(), z.string()))),
      round: whole.default(1),
      lease_months: maybeWhole,
      pets: maybeText,
      parking: maybeText,
      laundry: maybeText,
      utilities_included: maybeText,
      other_facts: maybeText,
      contact: maybeText,
      ...madeAndChanged,
    }),
    partOf: { property_id: 'properties' },
    pointsTo: { unit_id: 'units' },
    // Strangers read an ad on the sign, so its owner looks at it first.
    fillIn: (row) => ({ ...row, is_open: 0 }),
  },
  listing_photos: {
    columns: z.strictObject({ ...inCluster, listing_id: id, file_id: id, position: whole }),
    partOf: { listing_id: 'listings', file_id: 'files' },
  },
  listing_posts: {
    columns: z.strictObject({
      id,
      ...inCluster,
      listing_id: id,
      site: text,
      url: maybe(webAddress),
      posted_on: day,
      taken_down_on: maybeDay,
    }),
    partOf: { listing_id: 'listings' },
  },
  yard_signs: {
    columns: z.strictObject({
      ...inCluster,
      property_id: id,
      code: text,
      seal: maybeText,
      created_at: moment,
    }),
    partOf: { property_id: 'properties' },
  },
  applications: {
    columns: z.strictObject({
      id,
      ...inCluster,
      listing_id: id,
      round: whole.default(1),
      status: z.enum(['waiting', 'yes', 'no', 'taken_back']),
      terms_json: json(z.looseObject({ address: z.string(), landlord: z.string(), rent: price })),
      move_in_on: maybeDay,
      people: whole,
      pets: maybeText,
      created_at: moment,
      finished_at: maybeMoment,
      answered_at: maybeMoment,
      answer_json: maybe(json(z.looseObject({ answer: z.enum(['yes', 'no']) }))),
    }),
    partOf: { listing_id: 'listings' },
  },
  applicants: {
    columns: z.strictObject({
      id,
      application_id: id,
      ...inCluster,
      position: whole,
      name: oneLine,
      email: maybe(oneLine),
      phone: maybeText,
      token_hash: maybeText,
      about_json: maybe(json(z.looseObject({ income: price }))),
      paper_json: maybe(json(paper)),
      signed_at: maybeMoment,
      typed_name: maybeText,
      consent_version: maybeText,
      ip: maybeText,
      browser: maybeText,
      checks_json: json(z.partialRecord(z.enum(APPLICANT_CHECKS), day)).default('{}'),
    }),
    partOf: { application_id: 'applications' },
    // Nobody's link comes back.
    fillIn: (row) => ({ ...row, token_hash: null }),
  },
  house_rules: {
    columns: z.strictObject({
      ...inCluster,
      reminder_days: maybeWhole,
      repair_limit_cents: maybeWhole,
      warns_of_freeze: flag.default(0),
      tells_of_visits: flag.default(0),
      reminds_signers: flag.default(1),
      notes: maybeText,
      set_by: maybePerson,
      ...madeAndChanged,
    }),
    people: ['set_by'],
  },
  house_rule_vendors: {
    columns: z.strictObject({ ...inCluster, vendor_id: id }),
    partOf: { vendor_id: 'vendors' },
  },
  habits: {
    columns: z.strictObject({
      id,
      ...inCluster,
      about: text,
      is_on: flag,
      store: maybeText,
      category: category.nullable(),
      name_id: maybeId,
      property_id: maybeId,
      ...madeAndChanged,
    }),
    partOf: { property_id: 'properties' },
    pointsTo: { name_id: 'expense_names' },
  },
  drafts: {
    columns: z.strictObject({
      id,
      ...inCluster,
      kind: text,
      source: text,
      property: maybeText,
      record_json: anyRecord,
      agent_name: maybeText,
      created_at: moment,
      is_taken: z.literal(0).default(0),
    }),
  },
  activity_log: {
    columns: z.strictObject({
      id,
      ...inCluster,
      user_id: maybePerson,
      agent_name: maybeText,
      operation: text,
      summary: text,
      target_id: maybeText,
      before_json: maybe(json(z.unknown())),
      house_rule: maybeText,
      created_at: moment,
    }),
    people: ['user_id'],
  },
};
