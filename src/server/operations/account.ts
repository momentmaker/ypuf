import { z } from 'zod';
import { propertyUsage } from '../accounts.ts';
import { accountRead } from '../operation.ts';

export const accountOperations = [
  accountRead({
    name: 'get_account',
    description:
      'Start here. Returns the signed-in person, their clusters (shared groups of properties) with their role in each, waiting invitations, and how many properties they may add.',
    input: z.strictObject({}),
    async read(ctx) {
      const { userId } = ctx.actor;
      const [user, clusters, invitations] = await ctx.db.batch([
        ctx.db.prepare('SELECT id, name, email FROM "user" WHERE id = ?').bind(userId),
        ctx.db
          .prepare(
            `SELECT c.id, c.name, m.role FROM memberships m JOIN clusters c ON c.id = m.cluster_id
             WHERE m.user_id = ? ORDER BY c.created_at, c.rowid`,
          )
          .bind(userId),
        ctx.db
          .prepare(
            `SELECT i.id, i.role, c.name AS clusterName, COALESCE(NULLIF(s.name, ''), s.email) AS invitedBy
             FROM invitations i
             JOIN "user" u ON u.email = i.email AND u.emailVerified = 1
             JOIN clusters c ON c.id = i.cluster_id
             LEFT JOIN "user" s ON s.id = i.invited_by
             WHERE u.id = ? AND i.status = 'pending' ORDER BY i.created_at`,
          )
          .bind(userId),
      ]);
      const { limit, used } = await propertyUsage(ctx);
      return {
        user: user?.results[0],
        clusters: clusters?.results,
        invitations: invitations?.results,
        propertyLimit: limit,
        propertiesUsed: used,
      };
    },
  }),
];
