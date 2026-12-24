import { z } from 'zod';
import { type Role, roleAllows } from '../shared/roles.ts';
import type { AccountContext, ClusterContext } from './context.ts';
import { AppError, notFound } from './errors.ts';
import type { Change, ClusterOperation, Operation } from './operation.ts';

const APPROVAL_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

export async function runOperation(
  ctx: AccountContext,
  operation: Operation,
  rawInput: unknown,
  options: { approved: boolean } = { approved: false },
): Promise<unknown> {
  const input = parseInput(operation, rawInput);
  refuseWhatAgentsCannotDo(ctx, operation);
  if (operation.scope === 'account') {
    const prepared = await operation.prepare(ctx, input);
    return 'result' in prepared ? prepared.result : applyChange(ctx, operation.name, prepared.change, null);
  }
  const clusterCtx = await enterCluster(ctx, operation, input);
  const prepared = await operation.prepare(clusterCtx, input);
  if ('result' in prepared) return prepared.result;
  const { change } = prepared;
  const { agentName } = ctx.actor;
  if (operation.access !== 'approval' || agentName === null || options.approved) {
    return applyChange(ctx, operation.name, change, clusterCtx.clusterId);
  }
  const houseRule = (await operation.houseRule?.(clusterCtx, input)) ?? null;
  if (houseRule === null) {
    return requestApproval(clusterCtx, operation, input, change.summary ?? operation.name, agentName);
  }
  const result = await applyChange(ctx, operation.name, change, clusterCtx.clusterId, houseRule);
  return { ...(result as object), houseRule };
}

function parseInput(operation: Operation, rawInput: unknown): unknown {
  const parsed = operation.input.safeParse(rawInput);
  if (!parsed.success) throw new AppError('invalid_input', z.prettifyError(parsed.error));
  return parsed.data;
}

function refuseWhatAgentsCannotDo(ctx: AccountContext, operation: Operation): void {
  const { agentName, canWrite } = ctx.actor;
  if (operation.access === 'person' && agentName !== null) {
    throw new AppError('forbidden', 'Only a person can do this, on the ypuf website.');
  }
  if (operation.access !== 'read' && !canWrite) {
    throw new AppError('forbidden', 'This connection can only read. Reconnect and allow changes to do this.');
  }
}

async function enterCluster(
  ctx: AccountContext,
  operation: ClusterOperation,
  input: unknown,
): Promise<ClusterContext> {
  const clusterId = await operation.findCluster(ctx.db, input);
  const membership =
    clusterId === null
      ? null
      : await ctx.db
          .prepare('SELECT role FROM memberships WHERE cluster_id = ? AND user_id = ?')
          .bind(clusterId, ctx.actor.userId)
          .first<{ role: Role }>();
  if (clusterId === null || !membership) throw notFound('record');
  requireRole(membership.role, operation);
  return { ...ctx, clusterId, role: membership.role };
}

export function requireRole(actual: Role, operation: ClusterOperation): void {
  if (!roleAllows(actual, operation.role)) {
    throw new AppError(
      'forbidden',
      `This needs the ${operation.role} role. You are a ${actual} in this cluster.`,
    );
  }
}

/** What it takes to change something and log it. */
type Logging = Pick<AccountContext, 'db' | 'actor' | 'now'>;

export async function applyChange(
  ctx: Logging,
  operationName: string,
  change: Change<unknown>,
  clusterId: string | null,
  houseRule: string | null = null,
): Promise<unknown> {
  const [first, ...rest] = change.statements;
  const log =
    change.summary === null
      ? []
      : [logEntry(ctx, operationName, change, change.summary, clusterId, houseRule)];
  const [outcome] = await ctx.db.batch([first, ...log, ...rest]);
  if (!outcome?.meta.changes) throw change.refused;
  await change.afterwards?.();
  return change.result;
}

/** A deleted account leaves no user to point at, so the user id is looked up as it is written. */
function logEntry(
  ctx: Logging,
  operationName: string,
  change: Change<unknown>,
  summary: string,
  clusterId: string | null,
  houseRule: string | null,
): D1PreparedStatement {
  return ctx.db
    .prepare(
      `INSERT INTO activity_log
         (id, cluster_id, user_id, agent_name, operation, summary, target_id, before_json, created_at, house_rule)
       SELECT ?, ?, (SELECT id FROM "user" WHERE id = ?), ?, ?, ?, ?, ?, ?, ? WHERE changes() > 0`,
    )
    .bind(
      crypto.randomUUID(),
      change.logClusterId === undefined ? clusterId : change.logClusterId,
      ctx.actor.userId,
      ctx.actor.agentName,
      operationName,
      summary,
      change.targetId,
      change.before === undefined ? null : JSON.stringify(change.before),
      ctx.now.toISOString(),
      houseRule,
    );
}

async function requestApproval(
  ctx: ClusterContext,
  operation: ClusterOperation,
  input: unknown,
  summary: string,
  agentName: string,
): Promise<unknown> {
  const approvalId = crypto.randomUUID();
  await ctx.db
    .prepare(
      `INSERT INTO approvals
         (id, cluster_id, requested_by, agent_name, operation, input_json, summary, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      approvalId,
      ctx.clusterId,
      ctx.actor.userId,
      agentName,
      operation.name,
      JSON.stringify(input),
      summary,
      ctx.now.toISOString(),
      new Date(ctx.now.getTime() + APPROVAL_LIFETIME_MS).toISOString(),
    )
    .run();
  return {
    status: 'needs_approval',
    approvalId,
    summary,
    approveAt: new URL(`/approvals/${approvalId}`, ctx.settings.appUrl).toString(),
    message: 'Nothing has changed yet. A person has to approve this at the approveAt link.',
  };
}
