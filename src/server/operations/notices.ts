import { z } from 'zod';
import {
  isWrittenNotice,
  NOTICE_KINDS,
  NOTICE_WAYS,
  type NoticeKind,
  noticeProblems,
  type WrittenNotice,
} from '../../shared/notices.ts';
import { answersFor, unreadIn, writePaper } from '../../shared/papers/index.ts';
import type { Answers, Paper } from '../../shared/papers/paper.ts';
import { lastDayOfNotice } from '../../shared/papers/texas-days.ts';
import { isInTexas } from '../../shared/proof.ts';
import type { ClusterContext } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import { clusterChange } from '../operation.ts';
import { date, id, line } from './fields.ts';
import { findLease, leaseClusterOf, tenantNames, tenantsOf } from './leases.ts';
import { type NoticeRow, SELECT_NOTICE } from './notice-rows.ts';
import { answers, factsAbout, requireAgreement } from './papers.ts';
import { assignments, clusterOf, insertValues, withoutUndefined } from './sql.ts';

const MOST_FILES = 20;

async function findNotice(ctx: ClusterContext, noticeId: string): Promise<NoticeRow> {
  const row = await ctx.db
    .prepare(`${SELECT_NOTICE} WHERE n.id = ? AND n.cluster_id = ?`)
    .bind(noticeId, ctx.clusterId)
    .first<NoticeRow>();
  if (!row) throw notFound('notice');
  return row;
}

/** Null when it's gone. */
export function propertyOfNotice(ctx: ClusterContext, noticeId: string): Promise<string | null> {
  return ctx.db
    .prepare(
      `SELECT l.property_id FROM notices n JOIN leases l ON l.id = n.lease_id WHERE n.id = ? AND n.cluster_id = ?`,
    )
    .bind(noticeId, ctx.clusterId)
    .first<string>('property_id');
}

const TITLES: Record<NoticeKind, string> = {
  pay_or_vacate: 'Notice to pay rent or vacate',
  vacate: 'Notice to vacate',
  other: 'Notice',
};

const howItWasGiven = {
  givenOn: date.describe('The day they got it. For mail, the day it came, not the day it was sent'),
  givenAt: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time such as "16:30"')
    .nullable()
    .optional()
    .describe('Such as "16:30"'),
  how: z
    .enum(NOTICE_WAYS)
    .describe(
      'hand: to a tenant who is 16 or older. inside: left in plain sight inside the home. mail: also a delivery service. email: only when they agreed to it in writing',
    ),
  details: line(300).nullable().optional().describe('Who took it, where it was left, or the tracking number'),
  givenBy: line(120).nullable().optional().describe('Who gave it to them'),
  fileIds: z
    .array(id)
    .max(MOST_FILES)
    .optional()
    .describe('Photos and scans of it, added to the lease with create_upload'),
};
const leaveBy = date.nullable().optional();

/** Only what belongs to this lease, so that nobody else's papers end up in a court file. */
async function requireFiles(ctx: ClusterContext, leaseId: string, fileIds: string[] = []): Promise<void> {
  const found = await ctx.db
    .prepare(
      `SELECT count(*) AS n FROM files WHERE cluster_id = ? AND lease_id = ? AND id IN (SELECT value FROM json_each(?))`,
    )
    .bind(ctx.clusterId, leaseId, JSON.stringify(fileIds))
    .first<number>('n');
  if (found !== new Set(fileIds).size) {
    throw new AppError('invalid_input', 'Add the photos to this lease first.');
  }
}

/** What nobody may guess afterwards, because a judge compares it with the paper itself. */
const HAS_TO_SAY: Record<WrittenNotice, string[]> = {
  pay_or_vacate: ['owed', 'since', 'payHow', 'receivedOn', 'days', 'contact'],
  vacate: ['why', 'what', 'receivedOn', 'days', 'contact'],
};

interface Written {
  paper: Paper;
  leaveBy: string | null;
  /** When the paper leaves open from which day its days count. */
  openDays: number | null;
}

/** The paper as they got it, with the answers that the owner filled in. */
async function written(
  ctx: ClusterContext,
  {
    leaseId,
    kind,
    typed,
    givenOn,
  }: { leaseId: string; kind: WrittenNotice; typed: Answers; givenOn: string },
): Promise<Written> {
  await requireAgreement(ctx);
  const missing = HAS_TO_SAY[kind].filter((question) => typed[question] === undefined);
  if (missing.length > 0) {
    throw new AppError(
      'invalid_input',
      `Send what the paper says, also when ypuf filled it in by itself, and nothing for what it leaves open. Missing: ${missing.join(', ')}.`,
    );
  }
  const facts = await factsAbout(ctx, kind, { leaseId }, givenOn);
  const [unread] = unreadIn(kind, facts, typed);
  if (unread) throw new AppError('invalid_input', unread);
  const { receivedOn, days } = answersFor(kind, facts, typed);
  const count = days ? Number(days) : null;
  return {
    paper: writePaper(kind, facts, typed),
    leaveBy: count === null ? null : lastDayOfNotice(receivedOn || givenOn, count),
    openDays: receivedOn ? null : count,
  };
}

/** Photos that are in the trash, or somewhere else for now. They stay on the notice for when they come back. */
async function hiddenFiles(ctx: ClusterContext, { id: noticeId, filesJson }: NoticeRow): Promise<string[]> {
  const all = await ctx.db
    .prepare('SELECT files_json FROM notices WHERE id = ? AND cluster_id = ?')
    .bind(noticeId, ctx.clusterId)
    .first<string>('files_json');
  const shown = (JSON.parse(filesJson) as { id: string }[]).map((file) => file.id);
  return (JSON.parse(all ?? '[]') as string[]).filter((fileId) => !shown.includes(fileId));
}

export const noticeOperations = [
  clusterChange({
    name: 'record_notice',
    description:
      'Note that the tenants got a notice to leave. A court asks when and how. This gives them nothing: call it once the owner says they have it. A letter about anything else isn’t a notice. For a notice that write_paper filled in, send the answers that are on their paper, so that ypuf keeps every word.',
    input: z.strictObject({
      leaseId: id,
      kind: z.enum(NOTICE_KINDS),
      title: line(120).optional().describe('For one that ypuf didn’t write'),
      answers: answers.optional().describe('As in write_paper. Leave out for one that ypuf didn’t write'),
      leaveBy: leaveBy.describe('The last day that it gives them. Only for one that ypuf didn’t write'),
      ...howItWasGiven,
    }),
    role: 'manager',
    findCluster: (db, input) => leaseClusterOf(db, input.leaseId),
    access: 'write',
    async change(ctx, { leaseId, kind, title, answers: typed, leaveBy: until = null, fileIds, ...given }) {
      const lease = await findLease(ctx, leaseId);
      await requireFiles(ctx, leaseId, fileIds);
      if (typed && !isWrittenNotice(kind)) {
        throw new AppError('invalid_input', 'ypuf didn’t write this one. Leave out the answers.');
      }
      const own =
        typed && isWrittenNotice(kind)
          ? await written(ctx, { leaseId, kind, typed, givenOn: given.givenOn })
          : null;
      const noticeId = crypto.randomUUID();
      const now = ctx.now.toISOString();
      const last = own ? own.leaveBy : until;
      const row = insertValues({
        id: noticeId,
        cluster_id: ctx.clusterId,
        lease_id: leaseId,
        kind,
        title: own?.paper.title ?? title ?? TITLES[kind],
        paper_json: own && JSON.stringify(own.paper),
        leave_by: last,
        open_days: own?.openDays ?? null,
        given_on: given.givenOn,
        given_at: given.givenAt ?? null,
        how: given.how,
        details: given.details ?? null,
        given_by: given.givenBy ?? null,
        files_json: JSON.stringify(fileIds ?? []),
        created_at: now,
        updated_at: now,
      });
      return {
        statements: [
          ctx.db
            .prepare(`INSERT INTO notices (${row.columns}) VALUES (${row.placeholders})`)
            .bind(...row.values),
        ],
        refused: notFound('lease'),
        summary: `Note that ${tenantNames(tenantsOf(lease))} got a notice on ${given.givenOn}`,
        targetId: noticeId,
        result: {
          id: noticeId,
          leaveBy: last,
          problems: isInTexas(lease)
            ? noticeProblems({ leaveBy: last, givenOn: given.givenOn, how: given.how })
            : [],
        },
      };
    },
  }),

  clusterChange({
    name: 'update_notice',
    description:
      'Fix how or when they got a notice. This changes its photos, too. Send only the fields to change. The words of a notice that ypuf wrote stay as they were.',
    input: z.strictObject({
      noticeId: id,
      title: line(120).optional().describe('Only for one that ypuf didn’t write'),
      leaveBy: leaveBy.describe('The last day that it gives them. Only for one that ypuf didn’t write'),
      ...howItWasGiven,
      givenOn: howItWasGiven.givenOn.optional(),
      how: howItWasGiven.how.optional(),
    }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'notices', input.noticeId),
    access: 'write',
    async change(ctx, { noticeId, fileIds, ...fields }) {
      const before = await findNotice(ctx, noticeId);
      const { paperJson, openDays } = before;
      if (paperJson !== null && (fields.title !== undefined || fields.leaveBy !== undefined)) {
        throw new AppError('invalid_input', 'What ypuf wrote stays the way they got it.');
      }
      await requireFiles(ctx, before.leaseId, fileIds);
      const countsFrom = openDays !== null && fields.givenOn;
      const changed = withoutUndefined({
        title: fields.title,
        leave_by: countsFrom ? lastDayOfNotice(countsFrom, openDays) : fields.leaveBy,
        given_on: fields.givenOn,
        given_at: fields.givenAt,
        how: fields.how,
        details: fields.details,
        given_by: fields.givenBy,
        files_json: fileIds && JSON.stringify([...fileIds, ...(await hiddenFiles(ctx, before))]),
      });
      if (Object.keys(changed).length === 0) throw new AppError('invalid_input', 'Say what to change.');
      const { set, values } = assignments({ ...changed, updated_at: ctx.now.toISOString() });
      return {
        statements: [
          ctx.db
            .prepare(`UPDATE notices SET ${set} WHERE id = ? AND cluster_id = ?`)
            .bind(...values, noticeId, ctx.clusterId),
        ],
        refused: notFound('notice'),
        summary: `Edit how a notice was given: ${before.title}`,
        targetId: noticeId,
        before,
        result: { id: noticeId },
      };
    },
  }),

  clusterChange({
    name: 'delete_notice',
    description:
      'Delete the record of a notice. This is for one that was typed in twice, for example. Its photos stay with the lease.',
    input: z.strictObject({ noticeId: id }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'notices', input.noticeId),
    access: 'approval',
    async change(ctx, { noticeId }) {
      const before = await findNotice(ctx, noticeId);
      return {
        statements: [
          ctx.db.prepare('DELETE FROM notices WHERE id = ? AND cluster_id = ?').bind(noticeId, ctx.clusterId),
        ],
        refused: notFound('notice'),
        summary: `Delete the record of a notice: ${before.title}, given on ${before.givenOn}`,
        targetId: noticeId,
        before,
        result: { deleted: true },
      };
    },
  }),
];
