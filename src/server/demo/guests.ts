import { type Auth, GUEST_PATH } from '../auth.ts';
import { AppError } from '../errors.ts';
import { type DemoBase, homeOf } from './account.ts';
import { copyCluster } from './copy.ts';
import { sampleFor } from './sample.ts';

const HOURS_A_GUEST_STAYS = 24;
/** Keeps the database a sensible size however many people come. */
const MOST_GUESTS = 2000;
/** The three made-up ones, and room for a few of the visitor's own. */
const RENTALS_PER_GUEST = 6;

/** Gives a visitor an account full of made-up rentals. The response signs their browser in. */
export async function welcomeGuest(base: DemoBase, auth: Auth, request: Request): Promise<Response> {
  const { db, now } = base;
  const sample = await sampleFor(base);
  const guests = await db
    .prepare("SELECT count(*) AS count FROM demo_accounts WHERE kind = 'guest'")
    .first<{ count: number }>();
  if ((guests?.count ?? 0) >= MOST_GUESTS) {
    throw new AppError('limit_reached', 'The demo is full right now. Come back in an hour.');
  }
  const signedIn = await signInGuest(auth, base.settings.appUrl, request);
  if (!signedIn.ok) {
    const isTooOften = signedIn.status === 429;
    if (!isTooOften) throw new Error(`Guests can't sign in: ${signedIn.status} ${await signedIn.text()}`);
    throw new AppError('limit_reached', 'That’s a lot of fresh starts. Try again in an hour.');
  }
  const cookies = signedIn.headers.getSetCookie();
  const { url } = await signedIn.json<{ url?: string }>();
  const userId = await whoHas(auth, cookies);
  const expiresAt = new Date(now.getTime() + HOURS_A_GUEST_STAYS * 60 * 60 * 1000).toISOString();
  await db.batch([
    db
      .prepare(
        "INSERT INTO demo_accounts (user_id, kind, is_ready, created_at, expires_at) VALUES (?, 'guest', 1, ?, ?)",
      )
      .bind(userId, now.toISOString(), expiresAt),
    db
      .prepare('INSERT INTO account_limits (user_id, property_limit, updated_at) VALUES (?, ?, ?)')
      .bind(userId, RENTALS_PER_GUEST, now.toISOString()),
  ]);
  await copyCluster(base, sample, await homeOf(db, userId));
  return Response.json({ url: url ?? null }, { headers: cookies.map(asHeader) });
}

const asHeader = (cookie: string): [string, string] => ['set-cookie', cookie];

/** When an AI is waiting to be let in, the answer to signing in says where to go on, and not who came. */
async function whoHas(auth: Auth, cookies: string[]): Promise<string> {
  const cookie = cookies.map((one) => one.split(';')[0]).join('; ');
  const session = await auth.api.getSession({ headers: new Headers({ cookie }) });
  if (!session) throw new Error('A new guest should be signed in');
  return session.user.id;
}

/** Goes through the front door, so that the sign-in library counts how often one place asks. */
async function signInGuest(auth: Auth, appUrl: string, request: Request): Promise<Response> {
  const headers = new Headers({ 'content-type': 'application/json', origin: new URL(appUrl).origin });
  const address = request.headers.get('cf-connecting-ip');
  if (address) headers.set('cf-connecting-ip', address);
  return auth.handler(
    new Request(new URL(`/api/auth${GUEST_PATH}`, appUrl), {
      method: 'POST',
      headers,
      body: await request.text(),
    }),
  );
}

/** Deletes demo accounts whose time is up, with everything in them. */
export async function removeOldGuests(db: D1Database, now: Date): Promise<void> {
  const isOver = 'SELECT user_id FROM demo_accounts WHERE expires_at <= ?1';
  await db.batch([
    db
      .prepare(
        `DELETE FROM clusters WHERE id IN (SELECT cluster_id FROM memberships WHERE user_id IN (${isOver}))
           AND NOT EXISTS (SELECT 1 FROM memberships m WHERE m.cluster_id = clusters.id AND m.user_id NOT IN (${isOver}))`,
      )
      .bind(now.toISOString()),
    db.prepare(`DELETE FROM "user" WHERE id IN (${isOver})`).bind(now.toISOString()),
    db.prepare('DELETE FROM activity_log WHERE user_id IS NULL AND cluster_id IS NULL'),
  ]);
}
