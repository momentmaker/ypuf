import { z } from 'zod';
import { dollars, fromCents, toCents } from '../../shared/money.ts';
import type { RentReceived } from '../../shared/records.ts';
import { lateFeeAllowedFrom, STATE_RULES } from '../../shared/state-rules.ts';
import type { AccountContext, ClusterContext } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import { clusterChange, clusterRead } from '../operation.ts';
import { tellOfRent } from '../phones.ts';
import { date, id, line, positivePrice, year } from './fields.ts';
import { findLease, type LeaseRow, leaseClusterOf, standing, tenantNames, tenantsOf } from './leases.ts';
import { clusterOf } from './sql.ts';

/**
 * Money received from tenants in a year, by property, in cents: what they paid, plus what was kept from deposits.
 * This is line 3 of Schedule E for an owner who counts income when it arrives.
 */
export async function rentReceived(
  ctx: Pick<AccountContext, 'db'>,
  clusterId: string,
  forYear: number,
): Promise<Map<string, number>> {
  const { results } = await ctx.db
    .prepare(
      `SELECT propertyId, sum(cents) AS cents FROM (
         SELECT l.property_id AS propertyId, e.amount_cents AS cents
         FROM rent_entries e JOIN leases l ON l.id = e.lease_id
         WHERE e.cluster_id = ?1 AND e.kind = 'payment' AND substr(e.happened_on, 1, 4) = ?2
         UNION ALL
         SELECT l.property_id, kept.value ->> '$.cents'
         FROM leases l, json_each(l.deductions_json) AS kept
         WHERE l.cluster_id = ?1 AND substr(l.deposit_settled_on, 1, 4) = ?2
       ) GROUP BY propertyId`,
    )
    .bind(clusterId, String(forYear))
    .all<{ propertyId: string; cents: number }>();
  return new Map(results.map(({ propertyId, cents }) => [propertyId, cents]));
}

/** Charging too early can cost the owner three times the fee, so ypuf doesn't record it. */
function refuseEarlyLateFee(lease: LeaseRow, on: string): void {
  const rules = STATE_RULES[lease.state];
  if (!rules) return;
  const open = standing(lease, on).owed.find(
    ({ kind, cents, paidCents }) => kind === 'rent' && paidCents < cents,
  );
  if (!open) throw new AppError('invalid_input', 'No rent was late on that day.');
  const allowedFrom = lateFeeAllowedFrom(rules, open.on);
  if (on < allowedFrom) {
    throw new AppError(
      'invalid_input',
      `In ${rules.name}, a late fee is allowed from ${allowedFrom}: the rent has to be unpaid for ${rules.lateFee.fullDays} full days (${rules.lateFee.cite}).`,
    );
  }
}

const ENTRY_WORDS = { payment: 'payment', late_fee: 'late fee', charge: 'charge', credit: 'credit' } as const;

type NewEntry = {
  kind: keyof typeof ENTRY_WORDS;
  on: string;
  amount: string;
  note?: string | null | undefined;
};

async function addEntry(ctx: ClusterContext, lease: LeaseRow, { kind, on, amount, note }: NewEntry) {
  const entryId = crypto.randomUUID();
  return {
    statements: [
      ctx.db
        .prepare(
          `INSERT INTO rent_entries
             (id, cluster_id, lease_id, kind, happened_on, amount_cents, note, created_by, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          entryId,
          ctx.clusterId,
          lease.id,
          kind,
          on,
          toCents(amount),
          note ?? null,
          ctx.actor.userId,
          ctx.now.toISOString(),
        ),
    ] as [D1PreparedStatement],
    refused: notFound('lease'),
    summary: `Add ${ENTRY_WORDS[kind]} of ${dollars(fromCents(toCents(amount)))}, ${tenantNames(tenantsOf(lease))}`,
    targetId: entryId,
    result: { id: entryId },
  };
}

export const rentOperations = [
  clusterChange({
    name: 'record_payment',
    description:
      'Record money a tenant already paid. It goes to the oldest rent or charge that is still open. This moves no money.',
    input: z.strictObject({
      leaseId: id,
      paidOn: date,
      amount: positivePrice,
      note: line(200).nullable().optional().describe('Such as "Zelle" or "check 1042"'),
    }),
    role: 'manager',
    findCluster: (db, input) => leaseClusterOf(db, input.leaseId),
    access: 'write',
    change: async (ctx, { leaseId, paidOn, amount, note }) => ({
      ...(await addEntry(ctx, await findLease(ctx, leaseId), { kind: 'payment', on: paidOn, amount, note })),
      afterwards: () => tellOfRent(ctx, [{ leaseId, on: paidOn, cents: toCents(amount) }]),
    }),
  }),

  clusterChange({
    name: 'add_charge',
    description:
      "Add a charge besides the rent, or a credit. A charge is something such as a late fee or a window they broke, and a credit lowers what they owe. The days of a first or last month are rent, and on the lease already: change firstRent with update_lease, or lastRent with end_lease. get_lease says what the law allows for a late fee. The tenant isn't told.",
    input: z.strictObject({
      leaseId: id,
      kind: z.enum(['late_fee', 'charge', 'credit']),
      on: date.describe('The day it is due'),
      amount: positivePrice,
      note: line(200).nullable().optional().describe('What it is for'),
    }),
    role: 'manager',
    findCluster: (db, input) => leaseClusterOf(db, input.leaseId),
    access: 'write',
    async change(ctx, { leaseId, ...entry }) {
      const lease = await findLease(ctx, leaseId);
      if (entry.kind === 'late_fee') refuseEarlyLateFee(lease, entry.on);
      return addEntry(ctx, lease, entry);
    },
  }),

  clusterChange({
    name: 'delete_rent_entry',
    description: 'Delete a payment, fee, charge, or credit. A bank line it came from is open again.',
    input: z.strictObject({ entryId: id }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'rent_entries', input.entryId),
    access: 'approval',
    async change(ctx, { entryId }) {
      const before = await ctx.db
        .prepare(
          `SELECT e.kind, e.happened_on AS "on", e.amount_cents AS cents, e.note, e.lease_id AS leaseId,
                  l.tenants_json AS tenantsJson
           FROM rent_entries e JOIN leases l ON l.id = e.lease_id WHERE e.id = ? AND e.cluster_id = ?`,
        )
        .bind(entryId, ctx.clusterId)
        .first<{ kind: keyof typeof ENTRY_WORDS; cents: number; tenantsJson: string }>();
      if (!before) throw notFound('payment');
      return {
        statements: [
          ctx.db
            .prepare('DELETE FROM rent_entries WHERE id = ? AND cluster_id = ?')
            .bind(entryId, ctx.clusterId),
        ],
        refused: notFound('payment'),
        summary: `Delete ${ENTRY_WORDS[before.kind]} of ${dollars(fromCents(before.cents))}, ${tenantNames(tenantsOf(before))}`,
        targetId: entryId,
        before,
        result: { deleted: true },
      };
    },
  }),

  clusterRead({
    name: 'summarize_rent',
    description:
      'What tenants paid in a year, by property, including what was kept from deposits. This is line 3 of Schedule E for an owner who counts income when it arrives.',
    input: z.strictObject({ clusterId: id, year }),
    role: 'viewer',
    findCluster: async (_db, input) => input.clusterId,
    async read(ctx, input): Promise<RentReceived> {
      const received = await rentReceived(ctx, ctx.clusterId, input.year);
      return {
        year: input.year,
        properties: [...received].map(([propertyId, cents]) => ({ propertyId, received: fromCents(cents) })),
        total: fromCents([...received.values()].reduce((sum, cents) => sum + cents, 0)),
      };
    },
  }),
];
