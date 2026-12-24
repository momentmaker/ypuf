import { z } from 'zod';
import { daysBetween, MS_PER_DAY } from '../../shared/dates.ts';
import { localDate } from '../../shared/format.ts';
import {
  isOnlyATime,
  REMINDER_GAP_DAYS,
  reminderRuleWords,
  repairRuleWords,
} from '../../shared/house-rules.ts';
import { type Letter, rentReminder, visitNotice } from '../../shared/letters.ts';
import { fromCents } from '../../shared/money.ts';
import type { Message } from '../../shared/records.ts';
import { HOME_TIME_ZONE } from '../../shared/report.ts';
import type { ClusterContext } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import { id } from './fields.ts';
import { readHouseRules } from './house-rules.ts';
import { findLease, type LeaseRow, placeOf, standing, tenantsOf } from './leases.ts';

export const usualInput = {
  leaseId: id,
  about: z
    .discriminatedUnion('kind', [
      z.strictObject({ kind: z.literal('late_rent') }),
      z.strictObject({ kind: z.literal('repair_visit'), repairId: id }),
    ])
    .describe('repair_visit says who comes and when, so the repair needs both first'),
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
  const sender = await ctx.db
    .prepare(`SELECT COALESCE(NULLIF(name, ''), email) AS sender FROM "user" WHERE id = ?`)
    .bind(ctx.actor.userId)
    .first<string>('sender');
  if (sender === null) throw notFound('account');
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
): Promise<{ lease: LeaseRow; letter: Letter }> {
  const writing = await startWriting(ctx, leaseId);
  const { lease } = writing;
  if (about.kind === 'late_rent') {
    const reminder = writeReminder(writing);
    if (!reminder) throw new AppError('conflict', 'No rent is open on this lease.');
    return { lease, letter: reminder.letter };
  }
  const visit = (await visitsTo(ctx, writing)).find(({ repairId }) => repairId === about.repairId);
  if (!visit) {
    throw new AppError('conflict', 'Nobody is down for this repair at their home yet. Book it first.');
  }
  return { lease, letter: writeNotice(writing, visit) };
}

type Usual = { kind: 'late_rent'; openSince: string } | { kind: 'repair_visit'; visit: VisitRow };

const isSame = (message: Letter, letter: Letter): boolean =>
  message.subject === letter.subject && message.body === letter.body;

/** Which of ypuf's own messages this is, word for word and still true. Null for anything else. */
async function usualIn(ctx: ClusterContext, message: Message): Promise<Usual | null> {
  const writing = await startWriting(ctx, message.leaseId);
  const reminder = writeReminder(writing);
  if (reminder && isSame(message, reminder.letter)) {
    return { kind: 'late_rent', openSince: reminder.openSince };
  }
  const visit = (await visitsTo(ctx, writing)).find((one) => isSame(message, writeNotice(writing, one)));
  return visit ? { kind: 'repair_visit', visit } : null;
}

export const isUsual = async (ctx: ClusterContext, message: Message): Promise<boolean> =>
  (await usualIn(ctx, message)) !== null;

async function wasSent(
  { db }: ClusterContext,
  { leaseId }: Message,
  where: 'subject = ? AND sent_at > ?' | 'body = ?',
  ...values: string[]
): Promise<boolean> {
  const row = await db
    .prepare(`SELECT 1 FROM messages WHERE lease_id = ? AND sent_at IS NOT NULL AND ${where}`)
    .bind(leaseId, ...values)
    .first();
  return row !== null;
}

function wasRemindedLately(ctx: ClusterContext, message: Message): Promise<boolean> {
  const since = new Date(ctx.now.getTime() - REMINDER_GAP_DAYS * MS_PER_DAY).toISOString();
  return wasSent(ctx, message, 'subject = ? AND sent_at > ?', message.subject, since);
}

const wasToldThis = (ctx: ClusterContext, message: Message): Promise<boolean> =>
  wasSent(ctx, message, 'body = ?', message.body);

/** The house rule that lets this message go out without asking. Null when there is none. */
export async function ruleForMessage(ctx: ClusterContext, message: Message): Promise<string | null> {
  const { reminderDays, repairs } = await readHouseRules(ctx);
  if (reminderDays === null && repairs === null) return null;
  const usual = await usualIn(ctx, message);
  if (usual?.kind === 'late_rent') {
    const today = localDate(ctx.now, HOME_TIME_ZONE);
    const isDue = reminderDays !== null && daysBetween(usual.openSince, today) >= reminderDays;
    return isDue && !(await wasRemindedLately(ctx, message)) ? reminderRuleWords(reminderDays) : null;
  }
  if (!usual || repairs === null) return null;
  const { vendorId, arrival, isBooked } = usual.visit;
  const isCovered =
    isBooked === 1 &&
    repairs.vendors.some(({ id: trusted }) => trusted === vendorId) &&
    (arrival === null || isOnlyATime(arrival));
  return isCovered && !(await wasToldThis(ctx, message)) ? repairRuleWords(repairs) : null;
}
