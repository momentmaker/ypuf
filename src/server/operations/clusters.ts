import { z } from 'zod';
import type { ClusterContext } from '../context.ts';
import { notFound } from '../errors.ts';
import { sweepDeletedFiles } from '../files.ts';
import { accountChange, clusterChange } from '../operation.ts';
import { id, line } from './fields.ts';
import { alongWith } from './sql.ts';

export async function clusterName(ctx: ClusterContext): Promise<string> {
  const row = await ctx.db
    .prepare('SELECT name FROM clusters WHERE id = ?')
    .bind(ctx.clusterId)
    .first<{ name: string }>();
  if (!row) throw notFound('cluster');
  return row.name;
}

export const clusterOperations = [
  accountChange({
    name: 'create_cluster',
    description: 'Create a cluster: a group of properties that can be shared with other people.',
    input: z.strictObject({ name: line(100) }),
    access: 'write',
    async change(ctx, { name }) {
      const clusterId = crypto.randomUUID();
      const createdAt = ctx.now.toISOString();
      return {
        statements: [
          ctx.db
            .prepare('INSERT INTO clusters (id, name, created_at) VALUES (?, ?, ?)')
            .bind(clusterId, name, createdAt),
          ctx.db
            .prepare(
              "INSERT INTO memberships (cluster_id, user_id, role, created_at) VALUES (?, ?, 'admin', ?)",
            )
            .bind(clusterId, ctx.actor.userId, createdAt),
        ],
        refused: notFound('cluster'),
        summary: `Create cluster ${name}`,
        targetId: clusterId,
        logClusterId: clusterId,
        result: { id: clusterId, name },
      };
    },
  }),

  clusterChange({
    name: 'rename_cluster',
    description: 'Rename a cluster.',
    input: z.strictObject({ clusterId: id, name: line(100) }),
    role: 'admin',
    findCluster: async (_db, input) => input.clusterId,
    access: 'write',
    async change(ctx, { name }) {
      const before = await clusterName(ctx);
      return {
        statements: [ctx.db.prepare('UPDATE clusters SET name = ? WHERE id = ?').bind(name, ctx.clusterId)],
        refused: notFound('cluster'),
        summary: `Rename cluster ${before} to ${name}`,
        targetId: ctx.clusterId,
        before: { name: before },
        result: { id: ctx.clusterId, name },
      };
    },
  }),

  clusterChange({
    name: 'delete_cluster',
    description:
      'Permanently delete a cluster and everything in it, for everyone it is shared with. Suggest an export first.',
    input: z.strictObject({ clusterId: id }),
    role: 'admin',
    findCluster: async (_db, input) => input.clusterId,
    access: 'approval',
    async change(ctx) {
      const name = await clusterName(ctx);
      const properties = await ctx.db
        .prepare('SELECT count(*) AS count FROM properties WHERE cluster_id = ?')
        .bind(ctx.clusterId)
        .first<{ count: number }>();
      return {
        statements: [ctx.db.prepare('DELETE FROM clusters WHERE id = ?').bind(ctx.clusterId)],
        refused: notFound('cluster'),
        summary: `Delete cluster ${name}${alongWith([properties?.count ?? 0, 'property', 'properties'])} and all records and files`,
        targetId: ctx.clusterId,
        logClusterId: null,
        afterwards: () => sweepDeletedFiles(ctx.db, ctx.files, ctx.now),
        result: { deleted: true },
      };
    },
  }),
];
