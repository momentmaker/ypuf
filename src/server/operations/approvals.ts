import { z } from 'zod';
import { bookletFor } from '../../shared/lead.ts';
import { writePaper } from '../../shared/papers/index.ts';
import type { Approval, ApprovalDetail, PaperToSend } from '../../shared/records.ts';
import { roleAllows } from '../../shared/roles.ts';
import type { ClusterContext } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import { type ClusterOperation, clusterRead, type Operation } from '../operation.ts';
import { requireRole, runOperation } from '../run.ts';
import { answerInputOf, applicantsIn, lettersFor, propertyOfApplication } from './applications.ts';
import { billIfAny } from './bills.ts';
import { expenseIfAny } from './expenses.ts';
import { id } from './fields.ts';
import { fileIfAny, ruleAboutKeeping } from './files.ts';
import { dayFor, findLease, propertyOfLease, tenantsOf, withoutPhone } from './leases.ts';
import { propertyOfListing } from './listings.ts';
import { messageIfAny } from './messages.ts';
import { propertyOfNotice } from './notices.ts';
import { type SendOwnInput, writeOwn } from './own-papers.ts';
import { factsAbout } from './papers.ts';
import { repairIfAny } from './repairs.ts';
import type { SigningInput } from './signing.ts';
import { clusterOf } from './sql.ts';
import { stickerPlace } from './stickers.ts';
import { isUsual } from './usual-messages.ts';
import { type WalkThroughInput, writeWalk } from './walk-through.ts';

const PAGE_SIZE = 200;

const decideInput = z.strictObject({ approvalId: id, approve: z.boolean() });

interface ApprovalRow {
  operation: string;
  inputJson: string;
  agentName: string;
}

/** The records an operation can name in its input. */
interface Named {
  propertyId?: string;
  expenseId?: string;
  billId?: string;
  fileId?: string;
  repairId?: string;
  stickerId?: string;
  listingId?: string;
  leaseId?: string;
  entryId?: string;
  messageId?: string;
  applicationId?: string;
  noticeId?: string;
}

/** Records that are already gone come back as null. */
async function recordsIn(ctx: ClusterContext, named: Named) {
  const file = named.fileId ? await fileIfAny(ctx, named.fileId) : null;
  const expenseId = named.expenseId ?? file?.expenseId;
  const expense = expenseId ? await expenseIfAny(ctx, expenseId) : null;
  const bill = named.billId ? await billIfAny(ctx, named.billId) : null;
  const message = named.messageId ? await messageIfAny(ctx, named.messageId) : null;
  const repair = named.repairId ? await repairIfAny(ctx, named.repairId) : null;
  const listed = named.listingId ? await propertyOfListing(ctx, named.listingId) : null;
  const propertyId =
    named.propertyId ??
    expense?.propertyId ??
    bill?.propertyId ??
    file?.propertyId ??
    repair?.propertyId ??
    (named.stickerId ? await stickerPlace(ctx, named.stickerId) : null) ??
    listed ??
    (named.applicationId ? await propertyOfApplication(ctx, named.applicationId) : null) ??
    (named.noticeId ? await propertyOfNotice(ctx, named.noticeId) : null) ??
    (await propertyOfLease(ctx, { ...named, leaseId: named.leaseId ?? message?.leaseId }));
  return { clusterId: ctx.clusterId, propertyId, expense, bill, file, message, repair };
}

/** ?1 is the current time. */
const SELECT_APPROVAL = `
  SELECT a.id, a.operation, a.summary, a.agent_name AS agent, COALESCE(NULLIF(u.name, ''), u.email) AS person,
         a.requested_by AS personId,
         CASE WHEN a.status = 'pending' AND a.expires_at <= ?1 THEN 'expired' ELSE a.status END AS status,
         a.failure, a.created_at AS createdAt, a.expires_at AS expiresAt, a.decided_at AS decidedAt
  FROM approvals a JOIN "user" u ON u.id = a.requested_by`;

/** Why an answer to an application didn't work can say who is still waiting for it. */
const asSeenBy = ({ role }: ClusterContext, approval: Approval): Approval =>
  approval.operation === 'answer_application' && !roleAllows(role, 'manager')
    ? { ...approval, failure: null }
    : approval;

export const listApprovals = clusterRead({
  name: 'list_approvals',
  description: 'List what agents asked to do that needs a person to approve it, newest first.',
  input: z.strictObject({ clusterId: id }),
  role: 'viewer',
  findCluster: async (_db, input) => input.clusterId,
  async read(ctx): Promise<Approval[]> {
    const { results } = await ctx.db
      .prepare(
        `${SELECT_APPROVAL} WHERE a.cluster_id = ?2 ORDER BY a.created_at DESC, a.rowid DESC LIMIT ${PAGE_SIZE}`,
      )
      .bind(ctx.now.toISOString(), ctx.clusterId)
      .all<Approval>();
    return results.map((approval) => asSeenBy(ctx, approval));
  },
});

async function writeAgain(
  ctx: ClusterContext,
  operation: string,
  input: unknown,
): Promise<PaperToSend | null> {
  if (operation === 'send_own_paper') {
    const asked = input as SendOwnInput;
    const { own, facts, filled, marks, content } = await writeOwn(ctx, asked);
    if (own.fileId === null) return null;
    const booklet = bookletFor({ paper: 'own', title: own.name }, facts);
    return { content, emails: asked.emails, own: { fileId: own.fileId, filled, marks }, booklet };
  }
  if (operation === 'send_walk_through') {
    const { content, emails } = await writeWalk(ctx, input as WalkThroughInput);
    return { content, emails, own: null, booklet: null };
  }
  if (operation !== 'send_for_signing') return null;
  const { paper, answers = {}, emails, ...about } = input as SigningInput;
  const facts = await factsAbout(ctx, paper, about, dayFor(ctx, undefined));
  const content = writePaper(paper, facts, answers);
  return { content, emails, own: null, booklet: bookletFor({ paper, title: content.title }, facts) };
}

/** Null when what it's about is gone. */
async function ifPossible<Written>(write: Promise<Written>): Promise<Written | null> {
  try {
    return await write;
  } catch (thrown) {
    if (thrown instanceof AppError) return null;
    throw thrown;
  }
}

export const getApproval = clusterRead({
  name: 'get_approval',
  description:
    'See one thing an agent asked to do, the records it is about, and whether a person has approved it yet.',
  input: z.strictObject({ approvalId: id }),
  role: 'viewer',
  findCluster: (db, input) => clusterOf(db, 'approvals', input.approvalId),
  async read(ctx, { approvalId }): Promise<ApprovalDetail> {
    const [approval, input] = await Promise.all([
      ctx.db
        .prepare(`${SELECT_APPROVAL} WHERE a.id = ?2 AND a.cluster_id = ?3`)
        .bind(ctx.now.toISOString(), approvalId, ctx.clusterId)
        .first<Approval>(),
      ctx.db
        .prepare('SELECT input_json FROM approvals WHERE id = ?')
        .bind(approvalId)
        .first<string>('input_json'),
    ]);
    if (!approval || input === null) throw notFound('request');
    const asked: unknown = JSON.parse(input);
    const records = await recordsIn(ctx, asked as Named);
    const { message } = records;
    const isUsualMessage =
      ['send_message', 'text_message'].includes(approval.operation) &&
      message !== null &&
      (await isUsual(ctx, message));
    const isText = approval.operation === 'text_message' && message !== null;
    const { applicationId, fileId } = asked as Named;
    const isWaiting = approval.status === 'pending';
    // What people wrote to apply is only for managers, and so is who they are.
    const isManager = roleAllows(ctx.role, 'manager');
    const answersThem = isWaiting && isManager && approval.operation === 'answer_application';
    return {
      ...asSeenBy(ctx, approval),
      ...records,
      application: isManager && applicationId ? await applicantsIn(ctx, applicationId) : null,
      warning: approval.operation === 'delete_file' && fileId ? await ruleAboutKeeping(ctx, fileId) : null,
      toSign: isWaiting ? await ifPossible(writeAgain(ctx, approval.operation, asked)) : null,
      letters: (answersThem && (await ifPossible(lettersFor(ctx, answerInputOf(asked))))) || [],
      couldBeRule: approval.operation === 'book_repair' || isUsualMessage,
      noPhone: isText ? withoutPhone(tenantsOf(await findLease(ctx, message.leaseId))) : [],
    };
  },
});

/** Takes the lookup as an argument because the list of operations includes this one. */
export function decideApproval(findOperation: (name: string) => Operation | undefined): ClusterOperation {
  return {
    name: 'decide_approval',
    description: 'Approve or reject something an agent asked to do.',
    input: decideInput,
    access: 'person',
    scope: 'cluster',
    role: 'viewer',
    findCluster: (db, input) => clusterOf(db, 'approvals', decideInput.parse(input).approvalId),
    async prepare(ctx, input) {
      const { approvalId, approve } = decideInput.parse(input);
      const approval = await ctx.db
        .prepare(
          'SELECT operation, input_json AS inputJson, agent_name AS agentName FROM approvals WHERE id = ?',
        )
        .bind(approvalId)
        .first<ApprovalRow>();
      const operation = approval && findOperation(approval.operation);
      if (!approval || operation?.scope !== 'cluster') throw notFound('request');
      requireRole(ctx.role, operation);

      const now = ctx.now.toISOString();
      const claimed = await ctx.db
        .prepare(
          `UPDATE approvals SET status = ?, decided_by = ?, decided_at = ?
           WHERE id = ? AND status = 'pending' AND expires_at > ?`,
        )
        .bind(approve ? 'approved' : 'rejected', ctx.actor.userId, now, approvalId, now)
        .run();
      if (claimed.meta.changes === 0) {
        throw new AppError('conflict', 'This request was already decided, or it expired.');
      }
      if (!approve) return { result: { status: 'rejected' } };

      const approvedCtx = { ...ctx, actor: { ...ctx.actor, agentName: approval.agentName } };
      try {
        const result = await runOperation(approvedCtx, operation, JSON.parse(approval.inputJson), {
          approved: true,
        });
        return { result: { status: 'approved', result } };
      } catch (error) {
        const failure = error instanceof AppError ? error.message : 'Something went wrong.';
        await ctx.db
          .prepare("UPDATE approvals SET status = 'failed', failure = ? WHERE id = ?")
          .bind(failure, approvalId)
          .run();
        throw error;
      }
    },
  };
}
