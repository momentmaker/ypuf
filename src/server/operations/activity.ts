import { z } from 'zod';
import type { ActivityEntry } from '../../shared/records.ts';
import { clusterRead } from '../operation.ts';
import { id } from './fields.ts';

type ActivityRow = Omit<ActivityEntry, 'before'> & { beforeJson: string | null };

export const activityOperations = [
  clusterRead({
    name: 'list_activity',
    description:
      'List what changed in a cluster, newest first. It says who did it, whether an agent acted for them, and what an edit or deletion replaced.',
    input: z.strictObject({
      clusterId: id,
      limit: z.number().int().min(1).max(200).default(50),
      isByHouseRule: z
        .literal(true)
        .optional()
        .describe('Only what an agent did without asking, because a house rule allows it'),
      offset: z.number().int().min(0).default(0),
    }),
    role: 'viewer',
    findCluster: async (_db, input) => input.clusterId,
    async read(ctx, { limit, offset, isByHouseRule }): Promise<ActivityEntry[]> {
      const { results } = await ctx.db
        .prepare(
          `SELECT a.id, COALESCE(NULLIF(u.name, ''), u.email) AS person, a.agent_name AS agent, a.operation,
                  a.summary, a.house_rule AS houseRule, a.target_id AS targetId, a.before_json AS beforeJson, a.created_at AS createdAt
           FROM activity_log a LEFT JOIN "user" u ON u.id = a.user_id
           WHERE a.cluster_id = ? AND (a.house_rule IS NOT NULL OR ? IS NULL) ORDER BY a.created_at DESC, a.rowid DESC LIMIT ? OFFSET ?`,
        )
        .bind(ctx.clusterId, isByHouseRule ? 1 : null, limit, offset)
        .all<ActivityRow>();
      return results.map(({ beforeJson, ...entry }) => ({
        ...entry,
        before: beforeJson === null ? null : JSON.parse(beforeJson),
      }));
    },
  }),
];
