import { z } from 'zod';
import { type HouseRules, MOST_REMINDER_DAYS } from '../../shared/house-rules.ts';
import { fromCents, toCents } from '../../shared/money.ts';
import type { ClusterContext } from '../context.ts';
import { notFound } from '../errors.ts';
import { clusterChange, clusterRead } from '../operation.ts';
import { id, paragraph, positivePrice } from './fields.ts';
import { insertMany } from './sql.ts';

interface RulesRow {
  reminderDays: number | null;
  limitCents: number | null;
  warnsOfFreeze: number;
  notes: string | null;
  updatedAt: string;
  vendorsJson: string;
}

export async function readHouseRules({
  db,
  clusterId,
}: Pick<ClusterContext, 'db' | 'clusterId'>): Promise<HouseRules> {
  const row = await db
    .prepare(
      `SELECT reminder_days AS reminderDays, repair_limit_cents AS limitCents, warns_of_freeze AS warnsOfFreeze, notes, updated_at AS updatedAt,
              (SELECT json_group_array(json_object('id', id, 'name', name)) FROM (
                 SELECT v.id, v.name FROM house_rule_vendors h JOIN vendors v ON v.id = h.vendor_id
                 WHERE h.cluster_id = r.cluster_id ORDER BY v.name COLLATE NOCASE)) AS vendorsJson
       FROM house_rules r WHERE cluster_id = ?`,
    )
    .bind(clusterId)
    .first<RulesRow>();
  if (!row) {
    return {
      clusterId,
      reminderDays: null,
      repairs: null,
      warnsOfFreeze: false,
      notes: null,
      updatedAt: null,
    };
  }
  const { limitCents, warnsOfFreeze, vendorsJson, ...rules } = row;
  return {
    clusterId,
    ...rules,
    warnsOfFreeze: warnsOfFreeze === 1,
    repairs: limitCents === null ? null : { limit: fromCents(limitCents), vendors: JSON.parse(vendorsJson) },
  };
}

export async function isInHouseRules({ db }: ClusterContext, vendorId: string): Promise<boolean> {
  const row = await db.prepare('SELECT 1 FROM house_rule_vendors WHERE vendor_id = ?').bind(vendorId).first();
  return row !== null;
}

async function requireVendors({ db, clusterId }: ClusterContext, vendorIds: string[]): Promise<void> {
  const known = await db
    .prepare(
      `SELECT count(*) AS count FROM vendors WHERE cluster_id = ? AND id IN (SELECT value FROM json_each(?))`,
    )
    .bind(clusterId, JSON.stringify(vendorIds))
    .first<number>('count');
  if (known !== new Set(vendorIds).size) throw notFound('vendor');
}

export const houseRuleOperations = [
  clusterRead({
    name: 'get_house_rules',
    description:
      'What the owner lets you do without asking, and what else they want you to know. Read it before you work in a cluster, and follow the notes. reminderDays: a rent reminder from draft_usual_message goes out right away once rent was due that many days ago. repairs: book_repair goes ahead right away up to the limit with these vendors, and so does the message that tells the tenant. warnsOfFreeze: the message from draft_usual_message that a hard freeze is coming goes out right away, once for each freeze. Null, false, or no vendors means ask.',
    input: z.strictObject({ clusterId: id }),
    role: 'viewer',
    findCluster: async (_db, input) => input.clusterId,
    read: (ctx) => readHouseRules(ctx),
  }),

  clusterChange({
    name: 'set_house_rules',
    description: 'Say what an AI may do in a cluster without asking. Replaces the rules that were there.',
    input: z.strictObject({
      clusterId: id,
      reminderDays: z.number().int().min(1).max(MOST_REMINDER_DAYS).nullable(),
      repairs: z.strictObject({ limit: positivePrice, vendorIds: z.array(id).min(1).max(100) }).nullable(),
      warnsOfFreeze: z.boolean().default(false),
      notes: paragraph.nullable(),
    }),
    role: 'admin',
    findCluster: async (_db, input) => input.clusterId,
    access: 'person',
    async change(ctx, { clusterId, reminderDays, repairs, warnsOfFreeze, notes }) {
      const vendorIds = [...new Set(repairs?.vendorIds)];
      await requireVendors(ctx, vendorIds);
      const before = await readHouseRules(ctx);
      const vendors = vendorIds.map((vendorId) => ({ cluster_id: clusterId, vendor_id: vendorId }));
      return {
        statements: [
          ctx.db
            .prepare(
              `INSERT INTO house_rules (cluster_id, reminder_days, repair_limit_cents, warns_of_freeze, notes, created_at, updated_at)
               VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)
               ON CONFLICT (cluster_id) DO UPDATE SET reminder_days = excluded.reminder_days,
                 repair_limit_cents = excluded.repair_limit_cents,
                 warns_of_freeze = excluded.warns_of_freeze, notes = excluded.notes,
                 updated_at = excluded.updated_at`,
            )
            .bind(
              clusterId,
              reminderDays,
              repairs && toCents(repairs.limit),
              Number(warnsOfFreeze),
              notes,
              ctx.now.toISOString(),
            ),
          ctx.db.prepare('DELETE FROM house_rule_vendors WHERE cluster_id = ?').bind(clusterId),
          ...(vendors.length > 0 ? [insertMany(ctx.db, 'house_rule_vendors', vendors)] : []),
        ],
        refused: notFound('cluster'),
        summary: 'Change the house rules',
        targetId: clusterId,
        before,
        result: { clusterId },
      };
    },
  }),
];
