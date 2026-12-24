const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function limitQuery(email: string, limit: string, now: Date): { sql: string; params: string[] } {
  if (!EMAIL.test(email)) throw new Error(`Not an email address: ${email}`);
  if (!/^\d{1,6}$/.test(limit)) throw new Error(`Not a whole number: ${limit}`);
  return {
    sql: `INSERT INTO account_limits (user_id, property_limit, updated_at)
      SELECT id, CAST(? AS INTEGER), ? FROM "user" WHERE email = ?
      ON CONFLICT (user_id) DO UPDATE SET property_limit = excluded.property_limit, updated_at = excluded.updated_at
      RETURNING property_limit`,
    params: [limit, now.toISOString(), email.toLowerCase()],
  };
}
