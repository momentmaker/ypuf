import { onUserCreated } from '../accounts.ts';
import type { AccountContext } from '../context.ts';
import type { Place } from './copy.ts';

export interface DemoBase extends Omit<AccountContext, 'actor'> {
  /** The bytes of a picture in public/demo. */
  readPicture: (name: string) => Promise<ReadableStream<Uint8Array> | null>;
}

const MS_PER_HOUR = 60 * 60 * 1000;
/** Long enough that a few missed hourly runs don't leave the demo without its rentals. */
const HOURS_A_SAMPLE_LASTS = 72;

/** An account nobody signs in to. It isn't ready until the caller says so, so nobody sees half a story. */
export async function addDemoAccount(
  { db, now }: DemoBase,
  kind: 'sample' | 'neighbor',
  name: string,
): Promise<Place> {
  const userId = crypto.randomUUID();
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + HOURS_A_SAMPLE_LASTS * MS_PER_HOUR).toISOString();
  await db.batch([
    db
      .prepare(
        'INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 0, ?, ?)',
      )
      .bind(userId, name, `${kind}-${userId}@example.com`, createdAt, createdAt),
    db
      .prepare(
        'INSERT INTO demo_accounts (user_id, kind, is_ready, created_at, expires_at) VALUES (?, ?, 0, ?, ?)',
      )
      .bind(userId, kind, createdAt, expiresAt),
  ]);
  await onUserCreated(db, userId, now);
  return homeOf(db, userId);
}

export async function markReady({ db }: DemoBase, { userId }: Place): Promise<void> {
  await db.prepare('UPDATE demo_accounts SET is_ready = 1 WHERE user_id = ?').bind(userId).run();
}

export async function homeOf(db: D1Database, userId: string): Promise<Place> {
  const row = await db
    .prepare('SELECT cluster_id AS clusterId FROM memberships WHERE user_id = ?')
    .bind(userId)
    .first<{ clusterId: string }>();
  if (!row) throw new Error('A new account should have a cluster');
  return { userId, clusterId: row.clusterId };
}
