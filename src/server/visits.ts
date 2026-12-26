const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Sign-ins and rate limits hold network addresses, and codes hold email addresses. None are kept past their use. What
 * somebody put off is over once its day has come everywhere.
 */
export async function forgetOldVisits(db: D1Database, now: Date): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM session WHERE expiresAt <= ?').bind(now.toISOString()),
    db.prepare('DELETE FROM verification WHERE expiresAt <= ?').bind(now.toISOString()),
    db.prepare('DELETE FROM rateLimit WHERE lastRequest <= ?').bind(now.getTime() - DAY_MS),
    db
      .prepare('DELETE FROM put_off WHERE until < ?')
      .bind(new Date(now.getTime() - DAY_MS).toISOString().slice(0, 10)),
  ]);
}
