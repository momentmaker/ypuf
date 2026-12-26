import { z } from 'zod';
import { MOVE_IN_STEPS, type MoveInTicks, type MoveInWhat } from '../../shared/move-in.ts';
import { AppError } from '../errors.ts';
import { clusterChange } from '../operation.ts';
import { date, id, line } from './fields.ts';
import { findLease, leaseClusterOf, tenantNames, tenantsOf } from './leases.ts';

const LONGEST_NOTE = 200;

const tick = z.object({ on: z.iso.date(), note: z.string().max(LONGEST_NOTE).optional() });

/** What the column on a lease may hold. */
export const moveInTicks: z.ZodType<MoveInTicks> = z.strictObject({
  booklet: tick.optional(),
  lease: tick.optional(),
  deposit: tick.optional(),
  rent: tick.optional(),
  alarms: tick.optional(),
  walk: tick.optional(),
  keys: tick.optional(),
}) as z.ZodType<MoveInTicks>;

const DONE: Record<MoveInWhat, string> = {
  booklet: 'the lead paint booklet',
  lease: 'the signed lease',
  deposit: 'the deposit',
  rent: 'the first rent',
  locks: 'the new locks',
  alarms: 'the smoke alarms',
  walk: 'the walk-through',
  keys: 'the keys',
};

export const moveInOperations = [
  clusterChange({
    name: 'check_move_in',
    description:
      'Tick off a step for tenants who are moving in, or take that back. get_lease has the list under moveIn. Only for what the owner says is done. booklet: they got EPA’s booklet about lead. lease: signed on paper. deposit: it came in. locks: changed for these tenants. alarms: every smoke alarm was tested. keys: handed over. ypuf ticks off rent that is recorded, and a lease or a walk-through that was signed here, by itself.',
    input: z.strictObject({
      leaseId: id,
      what: z.enum(MOVE_IN_STEPS),
      on: date.nullable().describe('The day it was done. Null to take it back'),
      note: line(LONGEST_NOTE)
        .nullable()
        .optional()
        .describe('Such as what was handed over: "2 keys and 1 garage remote"'),
    }),
    role: 'manager',
    findCluster: (db, input) => leaseClusterOf(db, input.leaseId),
    access: 'write',
    async change(ctx, { leaseId, what, on, note }) {
      const lease = await findLease(ctx, leaseId);
      const kept = JSON.stringify({ on, ...(note && { note }) });
      // Joined to an empty text, because the note for undoing would otherwise hold JSON where the column holds text.
      const [set, value] =
        what === 'locks'
          ? ['rekeyed_on = ?1', on]
          : on === null
            ? ["move_in_json = json_remove(move_in_json, ?1) || ''", `$.${what}`]
            : [`move_in_json = json_set(move_in_json, '$.${what}', json(?1)) || ''`, kept];
      const who = tenantNames(tenantsOf(lease));
      return {
        statements: [
          ctx.db
            .prepare(
              `UPDATE leases SET ${set}, updated_at = ?2 WHERE id = ?3 AND cluster_id = ?4
                 AND (renews_id IS NULL OR ?5 = 'keys')`,
            )
            .bind(value, ctx.now.toISOString(), leaseId, ctx.clusterId, what),
        ],
        refused: new AppError('conflict', 'This lease renews another one, so nobody is moving in.'),
        summary: on === null ? `Untick ${DONE[what]} for ${who}` : `Tick off ${DONE[what]} for ${who}`,
        targetId: leaseId,
        before: { rekeyedOn: lease.rekeyedOn, moveIn: JSON.parse(lease.moveInJson) },
        result: { id: leaseId },
      };
    },
  }),
];
