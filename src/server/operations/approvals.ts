import { z } from 'zod';
import { AppError, notFound } from '../errors.ts';
import { type ClusterOperation, clusterRead, type Operation } from '../operation.ts';
import { requireRole, runOperation } from '../run.ts';
import { id } from './fields.ts';
import { clusterOf } from './sql.ts';

const PAGE_SIZE = 200;

const decideInput = z.strictObject({ approvalId: id, approve: z.boolean() });

interface ApprovalRow {
  operation: string;
  inputJson: string;
  agentName: string;
}

export const listApprovals = clusterRead({
  name: 'list_approvals',
  description: 'List what agents asked to do that needs a person to approve it, newest first.',
  input: z.strictObject({ clusterId: id }),
  role: 'viewer',
  findCluster: async (_db, input) => input.clusterId,
  async read(ctx) {
    const { results } = await ctx.db
      .prepare(
        `SELECT a.id, a.operation, a.summary, a.agent_name AS agent,
                COALESCE(NULLIF(u.name, ''), u.email) AS person,
                CASE WHEN a.status = 'pending' AND a.expires_at <= ? THEN 'expired' ELSE a.status END AS status,
                a.failure, a.created_at AS createdAt, a.expires_at AS expiresAt, a.decided_at AS decidedAt
         FROM approvals a JOIN "user" u ON u.id = a.requested_by
         WHERE a.cluster_id = ? ORDER BY a.created_at DESC, a.rowid DESC LIMIT ${PAGE_SIZE}`,
      )
      .bind(ctx.now.toISOString(), ctx.clusterId)
      .all();
    return results;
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
