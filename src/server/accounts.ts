import type { AccountContext } from './context.ts';
import { AppError } from './errors.ts';
import { UNLIMITED } from './settings.ts';

export const FIRST_CLUSTER_NAME = 'My rentals';

/** SQL that is true while an account may add this many properties. The arguments are placeholders, never values. */
export function hasRoomForProperties(accountId: string, count: string, defaultLimit: string): string {
  return `(SELECT count(*) FROM properties WHERE account_id = ${accountId}) + ${count}
    <= COALESCE((SELECT property_limit FROM account_limits WHERE user_id = ${accountId}), ${defaultLimit})`;
}

/** An install can be for some people only. They let others in by inviting them. */
export async function mayComeIn(
  db: D1Database,
  email: string,
  people: ReadonlySet<string> | null,
): Promise<boolean> {
  if (people === null || people.has(email)) return true;
  const row = await db
    .prepare(
      `SELECT EXISTS (SELECT 1 FROM "user" WHERE email = ?1)
           OR EXISTS (SELECT 1 FROM invitations WHERE email = ?1 AND status = 'pending') AS isExpected`,
    )
    .bind(email)
    .first<{ isExpected: number }>();
  return row?.isExpected === 1;
}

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

export function propertyLimitReached(ctx: AccountContext, problem: string): AppError {
  const { contactEmail } = ctx.settings;
  const next = contactEmail ? `Email ${contactEmail} to get more.` : 'Ask whoever runs this site for more.';
  return new AppError('limit_reached', `${problem} ${next}`);
}
