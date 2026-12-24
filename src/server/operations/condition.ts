import { z } from 'zod';
import { MOMENTS } from '../../shared/records.ts';
import { notFound } from '../errors.ts';
import { clusterChange } from '../operation.ts';
import { id, paragraph, room } from './fields.ts';
import { findLease, leaseClusterOf, tenantNames, tenantsOf } from './leases.ts';

export const conditionOperations = [
  clusterChange({
    name: 'note_condition',
    description:
      'Write down what a room looks like when the tenants move in or out. This replaces the earlier note for that room and moment. Photos go with create_upload, with the same room name. get_lease shows both moments side by side, which is what a deduction from the deposit rests on.',
    input: z.strictObject({
      leaseId: id,
      moment: z.enum(MOMENTS),
      room: room.describe('Such as "Kitchen". Use the same name at move-in and move-out'),
      note: paragraph.nullable().describe('Null to remove the note'),
    }),
    role: 'manager',
    findCluster: (db, input) => leaseClusterOf(db, input.leaseId),
    access: 'write',
    async change(ctx, { leaseId, moment, room, note }) {
      const lease = await findLease(ctx, leaseId);
      const before = await ctx.db
        .prepare('SELECT note FROM condition_notes WHERE lease_id = ? AND moment = ? AND room = ?')
        .bind(leaseId, moment, room)
        .first<{ note: string }>();
      const statement =
        note === null
          ? ctx.db
              .prepare('DELETE FROM condition_notes WHERE lease_id = ? AND moment = ? AND room = ?')
              .bind(leaseId, moment, room)
          : ctx.db
              .prepare(
                `INSERT INTO condition_notes (lease_id, cluster_id, moment, room, note, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?)
                 ON CONFLICT DO UPDATE SET note = excluded.note, updated_at = excluded.updated_at`,
              )
              .bind(leaseId, ctx.clusterId, moment, room, note, ctx.now.toISOString());
      return {
        statements: [statement],
        refused: notFound('note'),
        summary: `Note the ${room} at move-${moment}, ${tenantNames(tenantsOf(lease))}`,
        targetId: leaseId,
        ...(before ? { before } : {}),
        result: { id: leaseId },
      };
    },
  }),
];
