import { z } from 'zod';
import { OWNER_KINDS, type Owner } from '../../shared/records.ts';
import type { ClusterContext } from '../context.ts';
import { notFound } from '../errors.ts';
import { clusterChange, clusterRead } from '../operation.ts';
import { id, line } from './fields.ts';
import { assignments, clusterOf, withoutUndefined } from './sql.ts';

const kind = z.enum(OWNER_KINDS);

async function findOwner(ctx: ClusterContext, ownerId: string): Promise<{ name: string; kind: string }> {
  const owner = await ctx.db
    .prepare('SELECT name, kind FROM owners WHERE id = ? AND cluster_id = ?')
    .bind(ownerId, ctx.clusterId)
    .first<{ name: string; kind: string }>();
  if (!owner) throw notFound('owner');
  return owner;
}

export const ownerOperations = [
  clusterRead({
    name: 'list_owners',
    description: 'List the people and companies that own properties in a cluster.',
    input: z.strictObject({ clusterId: id }),
    role: 'viewer',
    findCluster: async (_db, input) => input.clusterId,
    async read(ctx): Promise<Owner[]> {
      const { results } = await ctx.db
        .prepare(
          `SELECT o.id, o.name, o.kind, count(po.property_id) AS propertyCount
           FROM owners o LEFT JOIN property_owners po ON po.owner_id = o.id
           WHERE o.cluster_id = ? GROUP BY o.id ORDER BY o.name`,
        )
        .bind(ctx.clusterId)
        .all<Owner>();
      return results;
    },
  }),

  clusterChange({
    name: 'create_owner',
    description:
      'Add a legal owner, such as a person or an LLC. This is who is on the deed, not who can sign in.',
    input: z.strictObject({ clusterId: id, name: line(200), kind }),
    role: 'manager',
    findCluster: async (_db, input) => input.clusterId,
    access: 'write',
    async change(ctx, input) {
      const ownerId = crypto.randomUUID();
      return {
        statements: [
          ctx.db
            .prepare('INSERT INTO owners (id, cluster_id, name, kind, created_at) VALUES (?, ?, ?, ?, ?)')
            .bind(ownerId, ctx.clusterId, input.name, input.kind, ctx.now.toISOString()),
        ],
        refused: notFound('cluster'),
        summary: `Add owner ${input.name}`,
        targetId: ownerId,
        result: { id: ownerId },
      };
    },
  }),

  clusterChange({
    name: 'update_owner',
    description: 'Change the name or kind of an owner. Send only the fields to change.',
    input: z.strictObject({ ownerId: id, name: line(200).optional(), kind: kind.optional() }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'owners', input.ownerId),
    access: 'write',
    async change(ctx, { ownerId, ...fields }) {
      const { set, values } = assignments(withoutUndefined(fields));
      const before = await findOwner(ctx, ownerId);
      return {
        statements: [
          ctx.db
            .prepare(`UPDATE owners SET ${set} WHERE id = ? AND cluster_id = ?`)
            .bind(...values, ownerId, ctx.clusterId),
        ],
        refused: notFound('owner'),
        summary: `Edit owner ${before.name}`,
        targetId: ownerId,
        before,
        result: { id: ownerId },
      };
    },
  }),

  clusterChange({
    name: 'delete_owner',
    description: 'Delete an owner and their shares. The properties stay.',
    input: z.strictObject({ ownerId: id }),
    role: 'admin',
    findCluster: (db, input) => clusterOf(db, 'owners', input.ownerId),
    access: 'approval',
    async change(ctx, { ownerId }) {
      const before = await findOwner(ctx, ownerId);
      return {
        statements: [
          ctx.db.prepare('DELETE FROM owners WHERE id = ? AND cluster_id = ?').bind(ownerId, ctx.clusterId),
        ],
        refused: notFound('owner'),
        summary: `Delete owner ${before.name}`,
        targetId: ownerId,
        before,
        result: { deleted: true },
      };
    },
  }),
];
