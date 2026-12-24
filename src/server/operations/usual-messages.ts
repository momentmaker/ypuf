import { z } from 'zod';
import { daysBetween, MS_PER_DAY } from '../../shared/dates.ts';
import { localDate } from '../../shared/format.ts';
import {
  type DueMessage,
  FREEZE_RULE_WORDS,
  type HouseRules,
  isOnlyATime,
  MOST_REMINDERS,
  REMINDER_GAP_DAYS,
  reminderRuleWords,
  repairRuleWords,
  VISIT_RULE_WORDS,
} from '../../shared/house-rules.ts';
import { freezeWarning, type Letter, rentReminder, visitNotice } from '../../shared/letters.ts';
import { fromCents } from '../../shared/money.ts';
import type { Message } from '../../shared/records.ts';
import { HOME_TIME_ZONE } from '../../shared/report.ts';
import type { Freeze } from '../../shared/weather.ts';
import type { ClusterContext } from '../context.ts';
import { AppError } from '../errors.ts';
import { id } from './fields.ts';
import { readHouseRules } from './house-rules.ts';
import { addressesOf, findLease, type LeaseRow, placeOf, senderOf, standing, tenantsOf } from './leases.ts';
import { freezeAt, STICKER_FOR, wasWarned } from './weather.ts';

export const usualInput = {
  leaseId: id,
  about: z
    .discriminatedUnion('kind', [
      z.strictObject({ kind: z.literal('late_rent') }),
      z.strictObject({ kind: z.literal('repair_visit'), repairId: id }),
      z.strictObject({ kind: z.literal('freeze') }),
    ])
    .describe(
      'repair_visit says who comes and when, so the repair needs both first. freeze says how to get ready for the hard freeze that get_weather found',
    ),
};

type About = z.infer<typeof usualInput.about>;

interface VisitRow {
  repairId: string;
  vendorId: string;
  vendor: string;
  scheduledOn: string;
  arrival: string | null;
  isTheirs: number;
  isBooked: number;
}

interface Writing {
  lease: LeaseRow;
  sender: string;
  today: string;
}

async function startWriting(ctx: ClusterContext, leaseId: string): Promise<Writing> {
  const lease = await findLease(ctx, leaseId);
  const sender = await senderOf(ctx);
  return { lease, sender, today: localDate(ctx.now, HOME_TIME_ZONE) };
}

/** Null when nothing is open, or they moved out. */
function writeReminder({ lease, sender, today }: Writing): { letter: Letter; openSince: string } | null {
  const { balanceCents, openSince } = standing(lease, today);
  if (balanceCents <= 0 || openSince === null || lease.movedOutOn !== null) return null;
  const about = {
    tenants: tenantsOf(lease),
    place: placeOf(lease),
    balance: fromCents(balanceCents),
    openSince,
  };
  return { letter: rentReminder({ lease: about, sender, today }), openSince };
}

const writeNotice = ({ lease, sender, today }: Writing, { isTheirs, ...visit }: VisitRow): Letter =>
  visitNotice(
    { lease: { tenants: tenantsOf(lease), place: placeOf(lease) }, sender, today },
    { ...visit, isTheirs: isTheirs === 1 },
  );

/** The freeze coming to the tenants' home, and what to tell them. Null when none is, or they moved out. */
async function writeWarning(
  ctx: ClusterContext,
  { lease, sender }: Writing,
): Promise<{ letter: Letter; freeze: Freeze } | null> {
  const freeze = lease.movedOutOn === null ? await freezeAt(ctx, lease.propertyId) : null;
  if (!freeze) return null;
  const sticker = await ctx.db
    .prepare(
      `SELECT water_shutoff AS waterShutoff, emergency_phone AS emergencyPhone FROM stickers
       WHERE id = (SELECT (${STICKER_FOR('l')}) FROM leases l WHERE l.id = ?)`,
    )
    .bind(lease.id)
    .first<{ waterShutoff: string | null; emergencyPhone: string | null }>();
  const about = { lease: { tenants: tenantsOf(lease), place: placeOf(lease) }, sender };
  const home = { freeze, waterShutoff: null, emergencyPhone: null, ...sticker };
  return { letter: freezeWarning(about, home), freeze };
}

/** Repairs still to come at the tenants' home, with who comes and when. */
async function visitsTo({ db }: ClusterContext, { lease, today }: Writing): Promise<VisitRow[]> {
  if (lease.movedOutOn !== null) return [];
  const { results } = await db
    .prepare(
      `SELECT r.id AS repairId, v.id AS vendorId, v.name AS vendor, r.scheduled_on AS scheduledOn, r.arrival,
              (r.sticker_id IS NOT NULL AND r.unit_id IS ?3) AS isTheirs,
              EXISTS (SELECT 1 FROM activity_log a WHERE a.cluster_id = r.cluster_id AND a.target_id = r.id
                AND a.operation = 'book_repair') AS isBooked
       FROM repairs r JOIN vendors v ON v.id = r.vendor_id
       WHERE r.cluster_id = ?1 AND r.property_id = ?2 AND (r.unit_id IS NULL OR ?3 IS NULL OR r.unit_id = ?3)
         AND r.done_on IS NULL AND r.scheduled_on >= ?4`,
    )
    .bind(lease.clusterId, lease.propertyId, lease.unitId, today)
    .all<VisitRow>();
  return results;
}

/** Writes one of ypuf's own messages from what the books say now. */
export async function writeUsual(
  ctx: ClusterContext,
  leaseId: string,
  about: About,
): Promise<{ lease: LeaseRow; letter: Letter; aboutFreeze?: string }> {
  const writing = await startWriting(ctx, leaseId);
  const { lease } = writing;
  if (about.kind === 'late_rent') {
    const reminder = writeReminder(writing);
    if (!reminder) throw new AppError('conflict', 'No rent is open on this lease.');
    return { lease, letter: reminder.letter };
  }
  if (about.kind === 'freeze') {
    const warning = await writeWarning(ctx, writing);
    if (!warning) throw new AppError('conflict', 'No hard freeze is coming there in the next three days.');
    return { lease, letter: warning.letter, aboutFreeze: warning.freeze.from };
  }
  const visit = (await visitsTo(ctx, writing)).find(({ repairId }) => repairId === about.repairId);
  if (!visit) {
    throw new AppError('conflict', 'Nobody is down for this repair at their home yet. Book it first.');
  }
  return { lease, letter: writeNotice(writing, visit) };
}

type Usual =
  | { kind: 'late_rent'; openSince: string }
  | { kind: 'freeze'; freeze: Freeze }
  | { kind: 'repair_visit'; visit: VisitRow };

const isSame = (message: Letter, letter: Letter): boolean =>
  message.subject === letter.subject && message.body === letter.body;

/** Which of ypuf's own messages this is, word for word and still true. Null for anything else. */
async function usualIn(ctx: ClusterContext, message: Words): Promise<Usual | null> {
  const writing = await startWriting(ctx, message.leaseId);
  const reminder = writeReminder(writing);
  if (reminder && isSame(message, reminder.letter)) {
    return { kind: 'late_rent', openSince: reminder.openSince };
  }
  const warning = await writeWarning(ctx, writing);
  if (warning && isSame(message, warning.letter)) return { kind: 'freeze', freeze: warning.freeze };
  const visit = (await visitsTo(ctx, writing)).find((one) => isSame(message, writeNotice(writing, one)));
  return visit ? { kind: 'repair_visit', visit } : null;
}

type Words = Pick<Message, 'leaseId' | 'subject' | 'body'>;

export const isUsual = async (ctx: ClusterContext, message: Message): Promise<boolean> =>
  (await usualIn(ctx, message)) !== null;

async function countSent(
  { db }: ClusterContext,
  { leaseId }: Words,
  where: 'subject = ? AND sent_at > ?' | 'body = ?',
  ...values: string[]
): Promise<number> {
  const sent = await db
    .prepare(`SELECT count(*) AS sent FROM messages WHERE lease_id = ? AND sent_at IS NOT NULL AND ${where}`)
    .bind(leaseId, ...values)
    .first<number>('sent');
  return sent ?? 0;
}

/** Not twice in a few days, and not forever. */
async function mayRemind(ctx: ClusterContext, message: Words, openSince: string): Promise<boolean> {
  const lately = new Date(ctx.now.getTime() - REMINDER_GAP_DAYS * MS_PER_DAY).toISOString();
  const sentSince = (moment: string) =>
    countSent(ctx, message, 'subject = ? AND sent_at > ?', message.subject, moment);
  const [recent, all] = await Promise.all([sentSince(lately), sentSince(openSince)]);
  return recent === 0 && all < MOST_REMINDERS;
}

const isNewToThem = async (ctx: ClusterContext, message: Words): Promise<boolean> =>
  (await countSent(ctx, message, 'body = ?', message.body)) === 0;

type SendingRules = Pick<HouseRules, 'reminderDays' | 'repairs' | 'tellsOfVisits' | 'warnsOfFreeze'>;

function visitRule({ repairs, tellsOfVisits }: SendingRules, visit: VisitRow): string | null {
  if (visit.arrival !== null && !isOnlyATime(visit.arrival)) return null;
  if (tellsOfVisits) return VISIT_RULE_WORDS;
  const isTrusted = repairs?.vendors.some(({ id: trusted }) => trusted === visit.vendorId) ?? false;
  return repairs && isTrusted && visit.isBooked === 1 ? repairRuleWords(repairs) : null;
}

/** The house rule that lets this message go out without asking. Null when there is none. */
async function ruleFor(ctx: ClusterContext, rules: SendingRules, message: Words): Promise<string | null> {
  const { reminderDays, repairs, tellsOfVisits, warnsOfFreeze } = rules;
  if (reminderDays === null && repairs === null && !tellsOfVisits && !warnsOfFreeze) return null;
  const usual = await usualIn(ctx, message);
  switch (usual?.kind) {
    case 'late_rent': {
      const today = localDate(ctx.now, HOME_TIME_ZONE);
      if (reminderDays === null || daysBetween(usual.openSince, today) < reminderDays) return null;
      return (await mayRemind(ctx, message, usual.openSince)) ? reminderRuleWords(reminderDays) : null;
    }
    case 'freeze':
      if (!warnsOfFreeze || (await wasWarned(ctx, message.leaseId, usual.freeze))) return null;
      return FREEZE_RULE_WORDS;
    case 'repair_visit': {
      const rule = visitRule(rules, usual.visit);
      return rule !== null && (await isNewToThem(ctx, message)) ? rule : null;
    }
    default:
      return null;
  }
}

export const ruleForMessage = async (ctx: ClusterContext, message: Message): Promise<string | null> =>
  ruleFor(ctx, await readHouseRules(ctx), message);

/** Everything ypuf could write to one lease about now. */
async function lettersFor(
  ctx: ClusterContext,
  writing: Writing,
): Promise<{ about: About; letter: Letter }[]> {
  const reminder = writeReminder(writing);
  const warning = await writeWarning(ctx, writing);
  const visits = await visitsTo(ctx, writing);
  return [
    ...(reminder ? [{ about: { kind: 'late_rent' as const }, letter: reminder.letter }] : []),
    ...(warning ? [{ about: { kind: 'freeze' as const }, letter: warning.letter }] : []),
    ...visits.map((visit) => ({
      about: { kind: 'repair_visit' as const, repairId: visit.repairId },
      letter: writeNotice(writing, visit),
    })),
  ];
}

/** What these rules would send right now, in the name of the person asking. Writes nothing down. */
export async function messagesDue(
  ctx: ClusterContext,
  rules: SendingRules,
): Promise<(DueMessage & { about: About })[]> {
  const today = localDate(ctx.now, HOME_TIME_ZONE);
  const { results } = await ctx.db
    .prepare(
      `SELECT id FROM leases l WHERE cluster_id = ?1 AND moved_out_on IS NULL AND starts_on <= ?2
         AND NOT EXISTS (SELECT 1 FROM leases next WHERE next.renews_id = l.id AND next.starts_on <= ?2)
       ORDER BY created_at, rowid`,
    )
    .bind(ctx.clusterId, today)
    .all<{ id: string }>();
  const due: (DueMessage & { about: About })[] = [];
  for (const { id: leaseId } of results) {
    const writing = await startWriting(ctx, leaseId);
    const tenants = tenantsOf(writing.lease);
    for (const { about, letter } of await lettersFor(ctx, writing)) {
      if ((await ruleFor(ctx, rules, { leaseId, ...letter })) === null) continue;
      due.push({
        leaseId,
        place: placeOf(writing.lease),
        tenants: tenants.map(({ name }) => name),
        to: addressesOf(tenants),
        ...letter,
        about,
      });
    }
  }
  return due;
}
