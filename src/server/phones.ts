import { daysAfter, MS_PER_DAY } from '../shared/dates.ts';
import { listOf, localDate } from '../shared/format.ts';
import { dollars, fromCents } from '../shared/money.ts';
import { thingsToDo } from '../shared/questions.ts';
import type { Language } from '../shared/translate.ts';
import { pageLocale, t } from '../shared/translate.ts';
import { type AccountContext, type ClusterContext, isAgent } from './context.ts';
import { inLanguage } from './language.ts';
import { type LeaseRow, placeOf, tenantNames, tenantsOf } from './operations/leases.ts';
import { type Lock, type PushKey, pushKey, sealMessage, signedBy } from './web-push.ts';

type Base = Omit<AccountContext, 'actor'>;

/** What a phone shows, and the page that it opens. */
export interface Note {
  title: string;
  body: string;
  path: string;
}

export interface PhoneAddress extends Lock {
  endpoint: string;
}

/** After that, the news is old, and it's on the home screen anyway. */
const SECONDS_TO_TRY = 24 * 60 * 60;
const GIVE_UP_AFTER_MS = 5000;
/** The answers that mean that somebody turned it off, that the browser is gone, or that it's too new. */
const IS_UNKNOWN = [404, 410];
/** Google doesn't know a new browser for its first seconds, so only an older one counts as gone. */
const DAYS_NEW = 1;

export interface Outgoing {
  note: Note;
  /** For the icon on the home screen. */
  count: number;
  language: string;
}

/** More than a phone shows, and short enough for the 4 KB that a message may have. */
const LONGEST_BODY = 200;
const shortened = (text: string): string =>
  text.length <= LONGEST_BODY ? text : `${text.slice(0, LONGEST_BODY - 1)}…`;

/** Newer iPhones show this by themselves, and every other browser leaves it to public/sw.js. */
function messageFor({ note, count, language }: Outgoing, appUrl: string): string {
  const { title, body: whole, path } = note;
  const [body, navigate] = [shortened(whole), new URL(path, appUrl).toString()];
  return JSON.stringify({
    web_push: 8030,
    app_badge: count,
    // iOS 18 looks for the number in here.
    notification: { title, body, navigate, lang: language, app_badge: count },
  });
}

/** False when the company behind the browser doesn't know it. Throws when nobody can say right now. */
export async function sendToPhone(
  { settings, sendToPushService, now }: Pick<Base, 'settings' | 'sendToPushService' | 'now'>,
  key: PushKey,
  phone: PhoneAddress,
  outgoing: Outgoing,
): Promise<boolean> {
  const { endpoint } = phone;
  const response = await sendToPushService(
    new Request(endpoint, {
      method: 'POST',
      headers: {
        authorization: await signedBy(key, { endpoint, appUrl: settings.appUrl, now }),
        'content-encoding': 'aes128gcm',
        'content-type': 'application/octet-stream',
        ttl: String(SECONDS_TO_TRY),
        urgency: 'high',
      },
      body: await sealMessage(messageFor(outgoing, settings.appUrl), phone),
      redirect: 'manual',
      signal: AbortSignal.timeout(GIVE_UP_AFTER_MS),
    }),
  );
  await response.body?.cancel();
  if (IS_UNKNOWN.includes(response.status)) return false;
  if (!response.ok) throw new Error(`${new URL(endpoint).host} answered ${response.status}`);
  return true;
}

interface PhoneRow extends PhoneAddress {
  id: string;
  userId: string;
  timeZone: string;
  language: Language;
}

/** Everyone who can do something about the rentals in a cluster. */
export async function managersOf(db: D1Database, clusterId: string): Promise<string[]> {
  const { results } = await db
    .prepare(`SELECT user_id AS id FROM memberships WHERE cluster_id = ? AND role IN ('manager', 'admin')`)
    .bind(clusterId)
    .all<{ id: string }>();
  return results.map(({ id }) => id);
}

/**
 * Tells people on the phones where they turned it on. What happened counts whether or not that works, so this never
 * fails. `write` runs in the language of each person.
 */
export async function tellPhones(base: Base, userIds: string[], write: () => Note): Promise<void> {
  if (base.settings.isDemo || userIds.length === 0) return;
  try {
    const { results: phones } = await base.db
      .prepare(
        `SELECT p.id, p.user_id AS userId, p.endpoint, p.public_key AS publicKey, p.auth_secret AS authSecret,
                p.time_zone AS timeZone, COALESCE(l.language, 'en') AS language
         FROM phones p LEFT JOIN account_languages l ON l.user_id = p.user_id
         WHERE p.user_id IN (SELECT value FROM json_each(?))`,
      )
      .bind(JSON.stringify(userIds))
      .all<PhoneRow>();
    if (phones.length === 0) return;
    const key = await pushKey(base);
    await Promise.all(
      [...Map.groupBy(phones, ({ userId }) => userId).values()].map((own) =>
        tellPerson(base, key, own, write),
      ),
    );
  } catch (error) {
    notTold(error);
  }
}

type Person = Pick<PhoneRow, 'userId' | 'timeZone' | 'language'>;

/** The note in the language of a person, with how much needs them right now. */
export async function addressTo(
  base: Base,
  { userId, timeZone, language }: Person,
  write: () => Note,
): Promise<Outgoing> {
  const ctx = { ...base, actor: { userId, agentName: null, canWrite: false } };
  // Only here, because the home screen knows about papers to sign, and those tell phones.
  const { readHome } = await import('./operations/home.ts');
  const count = thingsToDo(await readHome(ctx, localDate(base.now, timeZone)));
  return inLanguage(language, () => ({ note: write(), count, language: pageLocale() }));
}

async function tellPerson(base: Base, key: PushKey, phones: PhoneRow[], write: () => Note): Promise<void> {
  const [first] = phones;
  if (!first) return;
  const outgoing = await addressTo(base, first, write);
  await Promise.all(
    phones.map(async (phone) => {
      try {
        if (await sendToPhone(base, key, phone, outgoing)) return;
        await base.db
          .prepare('DELETE FROM phones WHERE id = ? AND created_at <= ?')
          .bind(phone.id, new Date(base.now.getTime() - DAYS_NEW * MS_PER_DAY).toISOString())
          .run();
      } catch (error) {
        notTold(error);
      }
    }),
  );
}

const notTold = (error: unknown): void =>
  console.error('A notification did not go out', error instanceof Error ? error.message : 'unknown');

/** Older payments are somebody bringing in their records. */
const DAYS_OF_NEWS = 7;

interface Received {
  leaseId: string;
  on: string;
  cents: number;
}

type Payer = Pick<LeaseRow, 'id' | 'street' | 'nickname' | 'unit'> & { tenantsJson: string };

/** Tells everyone who runs the place, except for a person who wrote it down themselves. Never fails, either. */
export const tellOfRent = (ctx: ClusterContext, received: Received[]): Promise<void> =>
  tellOthers(ctx, received).catch(notTold);

async function tellOthers(ctx: ClusterContext, received: Received[]): Promise<void> {
  const since = daysAfter(ctx.now.toISOString().slice(0, 10), -DAYS_OF_NEWS);
  const news = received.filter(({ on }) => on >= since);
  if (news.length === 0) return;
  const knows = isAgent(ctx.actor) ? null : ctx.actor.userId;
  const others = (await managersOf(ctx.db, ctx.clusterId)).filter((id) => id !== knows);
  if (others.length === 0) return;
  const [{ results: payers }, name] = await Promise.all([
    ctx.db
      .prepare(
        `SELECT l.id, l.tenants_json AS tenantsJson, p.street, p.nickname, u.name AS unit
         FROM leases l JOIN properties p ON p.id = l.property_id LEFT JOIN units u ON u.id = l.unit_id
         WHERE l.id IN (SELECT value FROM json_each(?)) ORDER BY l.created_at, l.rowid`,
      )
      .bind(JSON.stringify(news.map(({ leaseId }) => leaseId)))
      .all<Payer>(),
    ctx.db.prepare('SELECT name FROM "user" WHERE id = ?').bind(ctx.actor.userId).first<string>('name'),
  ]);
  const total = news.reduce((cents, one) => cents + one.cents, 0);
  const [only, ...more] = payers;
  if (!only) return;
  await tellPhones(ctx, others, () => {
    const who =
      more.length === 0
        ? t`From ${tenantNames(tenantsOf(only))} at ${placeOf(only)}`
        : t`From ${listOf(payers.map((payer) => tenantNames(tenantsOf(payer))))}`;
    return {
      title: t`Rent came in: ${dollars(fromCents(total))}`,
      body: t`${who}. ${ctx.actor.agentName || name || t`Somebody`} wrote it down.`,
      path: more.length === 0 ? `/leases/${only.id}` : '/rent',
    };
  });
}
