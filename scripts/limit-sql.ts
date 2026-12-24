const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The wrangler command line cannot take values separately, so both are checked before they go into the text. */
export function limitSql(email: string, limit: string, now: Date): string {
  if (!EMAIL.test(email)) throw new Error(`Not an email address: ${email}`);
  if (!/^\d{1,6}$/.test(limit)) throw new Error(`Not a whole number: ${limit}`);
  const quotedEmail = `'${email.toLowerCase().replaceAll("'", "''")}'`;
  return `INSERT INTO account_limits (user_id, property_limit, updated_at)
    SELECT id, ${limit}, '${now.toISOString()}' FROM "user" WHERE email = ${quotedEmail}
    ON CONFLICT (user_id) DO UPDATE SET property_limit = excluded.property_limit, updated_at = excluded.updated_at
    RETURNING property_limit`;
}
