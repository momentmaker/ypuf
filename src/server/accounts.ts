import type { AccountContext } from './context.ts';
import { AppError } from './errors.ts';
import { UNLIMITED } from './settings.ts';

const FIRST_CLUSTER_NAME = 'My rentals';

/** A property may be added while this is true. Bind: account id, account id, default limit. */
export const HAS_ROOM_FOR_PROPERTY = `(SELECT count(*) FROM properties WHERE account_id = ?)
  < COALESCE((SELECT property_limit FROM account_limits WHERE user_id = ?), ?)`;

export async function onUserCreated(db: D1Database, userId: string, now: Date): Promise<void> {
  const clusterId = crypto.randomUUID();
  const createdAt = now.toISOString();
  await db.batch([
    db
      .prepare('INSERT INTO clusters (id, name, created_at) VALUES (?, ?, ?)')
      .bind(clusterId, FIRST_CLUSTER_NAME, createdAt),
    db
      .prepare("INSERT INTO memberships (cluster_id, user_id, role, created_at) VALUES (?, ?, 'admin', ?)")
      .bind(clusterId, userId, createdAt),
  ]);
}

export async function setPropertyLimit(
  db: D1Database,
  email: string,
  limit: number,
  now: Date,
): Promise<void> {
  const { meta } = await db
    .prepare(
      `INSERT INTO account_limits (user_id, property_limit, updated_at)
       SELECT id, ?, ? FROM "user" WHERE email = ?
       ON CONFLICT (user_id) DO UPDATE SET property_limit = excluded.property_limit, updated_at = excluded.updated_at`,
    )
    .bind(limit, now.toISOString(), email.toLowerCase())
    .run();
  if (meta.changes === 0) throw new AppError('not_found', `No account uses ${email}.`);
}

export async function propertyUsage(ctx: AccountContext): Promise<{ limit: number | null; used: number }> {
  const row = await ctx.db
    .prepare(
      `SELECT (SELECT count(*) FROM properties WHERE account_id = ?) AS used,
              COALESCE((SELECT property_limit FROM account_limits WHERE user_id = ?), ?) AS "limit"`,
    )
    .bind(ctx.actor.userId, ctx.actor.userId, ctx.settings.propertyLimit)
    .first<{ used: number; limit: number }>();
  if (!row) throw new Error('Counting properties returned nothing');
  return { used: row.used, limit: row.limit === UNLIMITED ? null : row.limit };
}

export function propertyLimitReached(ctx: AccountContext, whose: string): AppError {
  const { contactEmail } = ctx.settings;
  const next = contactEmail ? `Email ${contactEmail} to get more.` : 'Ask whoever runs this site for more.';
  return new AppError('limit_reached', `${whose} at the property limit. ${next}`);
}
