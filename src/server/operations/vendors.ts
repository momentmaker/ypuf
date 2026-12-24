import { z } from 'zod';
import type { Vendor } from '../../shared/repairs.ts';
import type { ClusterContext } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import { clusterChange, clusterRead } from '../operation.ts';
import { id, line, paragraph } from './fields.ts';
import { isInHouseRules } from './house-rules.ts';
import { assignments, clusterOf, insertValues, withoutUndefined } from './sql.ts';

const optionalFields = {
  trade: line(60).nullable().optional().describe('What they do, such as "Plumber"'),
  phone: line(40).nullable().optional(),
  email: z.email().max(200).nullable().optional(),
  notes: paragraph.nullable().optional(),
};

const SELECT_VENDOR = `
  SELECT id, cluster_id AS clusterId, name, trade, phone, email, notes,
         (SELECT count(*) FROM repairs WHERE repairs.vendor_id = vendors.id) AS repairCount,
         created_at AS createdAt, updated_at AS updatedAt
  FROM vendors`;

export async function findVendor(ctx: ClusterContext, vendorId: string): Promise<Vendor> {
  const row = await ctx.db
    .prepare(`${SELECT_VENDOR} WHERE id = ? AND cluster_id = ?`)
    .bind(vendorId, ctx.clusterId)
    .first<Vendor>();
  if (!row) throw notFound('vendor');
  return row;
}

export async function requireVendor(ctx: ClusterContext, vendorId: string | null | undefined): Promise<void> {
  if (vendorId) await findVendor(ctx, vendorId);
}

export const vendorOperations = [
  clusterRead({
    name: 'list_vendors',
    description: 'List the people the owner calls for repairs, such as plumbers and electricians.',
    input: z.strictObject({ clusterId: id }),
    role: 'viewer',
    findCluster: async (_db, input) => input.clusterId,
    async read(ctx): Promise<Vendor[]> {
      const { results } = await ctx.db
        .prepare(`${SELECT_VENDOR} WHERE cluster_id = ? ORDER BY name COLLATE NOCASE, rowid`)
        .bind(ctx.clusterId)
        .all<Vendor>();
      return results;
    },
  }),

  clusterChange({
    name: 'create_vendor',
    description: 'Add someone the owner calls for repairs.',
    input: z.strictObject({ clusterId: id, name: line(200), ...optionalFields }),
    role: 'manager',
    findCluster: async (_db, input) => input.clusterId,
    access: 'write',
    async change(ctx, { clusterId, ...fields }) {
      const vendorId = crypto.randomUUID();
      const createdAt = ctx.now.toISOString();
      const row = insertValues({
        id: vendorId,
        cluster_id: clusterId,
        ...withoutUndefined(fields),
        created_at: createdAt,
        updated_at: createdAt,
      });
      return {
        statements: [
          ctx.db
            .prepare(`INSERT INTO vendors (${row.columns}) VALUES (${row.placeholders})`)
            .bind(...row.values),
        ],
        refused: notFound('cluster'),
        summary: `Add ${fields.name} to the people you call`,
        targetId: vendorId,
        result: { id: vendorId },
      };
    },
  }),

  clusterChange({
    name: 'update_vendor',
    description:
      'Change someone the owner calls for repairs. Send only the fields to change. Null clears an optional field.',
    input: z.strictObject({ vendorId: id, name: line(200).optional(), ...optionalFields }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'vendors', input.vendorId),
    access: 'write',
    async change(ctx, { vendorId, ...fields }) {
      const { set, values } = assignments(withoutUndefined(fields));
      const before = await findVendor(ctx, vendorId);
      if (ctx.actor.agentName !== null && (await isInHouseRules(ctx, vendorId))) {
        throw new AppError(
          'forbidden',
          'The house rules name this person, so only the owner can change them, on the ypuf website.',
        );
      }
      return {
        statements: [
          ctx.db
            .prepare(`UPDATE vendors SET ${set}, updated_at = ? WHERE id = ? AND cluster_id = ?`)
            .bind(...values, ctx.now.toISOString(), vendorId, ctx.clusterId),
        ],
        refused: notFound('vendor'),
        summary: `Edit ${before.name}, who you call for repairs`,
        targetId: vendorId,
        before,
        result: { id: vendorId },
      };
    },
  }),

  clusterChange({
    name: 'delete_vendor',
    description: 'Delete someone the owner calls for repairs. The repairs and expenses stay.',
    input: z.strictObject({ vendorId: id }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'vendors', input.vendorId),
    access: 'approval',
    async change(ctx, { vendorId }) {
      const before = await findVendor(ctx, vendorId);
      return {
        statements: [
          ctx.db.prepare('DELETE FROM vendors WHERE id = ? AND cluster_id = ?').bind(vendorId, ctx.clusterId),
        ],
        refused: notFound('vendor'),
        summary: `Delete ${before.name} from the people you call`,
        targetId: vendorId,
        before,
        result: { deleted: true },
      };
    },
  }),
];
