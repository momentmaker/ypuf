import { z } from 'zod';
import { readable } from '../shared/street.ts';
import { COUNTIES, COUNTY_IDS, type CountyId } from '../shared/taxes.ts';
import type { Language } from '../shared/translate.ts';
import type { AccountContext, EmailMessage } from './context.ts';
import { AppError } from './errors.ts';
import { inLanguage } from './language.ts';
import { firstEmail, type HomeNews, openingEmail, valuesEmail } from './reminder-letters.ts';
import type { Settings } from './settings.ts';
import { findByAccount } from './taxes/parcels.ts';
import { checkAddress } from './taxes/public-check.ts';
import { readRolls } from './taxes/standing.ts';

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const DAYS_TO_CONFIRM = 3;
const REST_BETWEEN_EMAILS_MS = 10 * MINUTE_MS;
const MOST_HOMES = 20;
/** Resend sends 100 emails a day for free. Signing in needs some of them. */
const MOST_FIRST_EMAILS_A_DAY = 30;
const MOST_REMINDERS_PER_RUN = 2;

type Base = Omit<AccountContext, 'actor'>;

const Request = z
  .strictObject({
    email: z.email('Type an email address, such as you@example.com.').max(254).toLowerCase(),
    home: z.strictObject({ county: z.enum(COUNTY_IDS), account: z.string().min(1).max(30) }).optional(),
    wantsOpening: z.boolean().default(false),
  })
  .refine(({ home, wantsOpening }) => home || wantsOpening, 'Say what to write to you about.');

/** What someone's list says. */
export interface ReminderList {
  homes: string[];
  wantsOpening: boolean;
}

interface AskedHome {
  county: CountyId;
  account: string;
  address: string;
  taxYear: number;
}

/** A private install doesn't write to strangers unless its owner is about to let everyone in. */
export function takesReminders({ isDemo, people, isOpeningSoon }: Settings): boolean {
  return !isDemo && (people === null || isOpeningSoon);
}

async function findAskedHome(
  counties: D1Database | null,
  asked: { county: CountyId; account: string },
): Promise<AskedHome> {
  const [[home] = []] = counties ? await findByAccount(counties, [asked]) : [];
  if (!home) throw new AppError('invalid_input', 'The county has no such home. Look up the address again.');
  return { ...asked, address: readable(home.address), taxYear: home.taxYear };
}

/** Puts someone on the list. Nothing else goes out until they click the link in the first email. */
export async function askForReminder(base: Base, input: unknown, language: Language): Promise<void> {
  if (!takesReminders(base.settings)) {
    throw new AppError('forbidden', 'This ypuf doesn’t send reminders.');
  }
  const parsed = Request.safeParse(input);
  if (!parsed.success) {
    throw new AppError('invalid_input', parsed.error.issues[0]?.message ?? 'Something is missing.');
  }
  const { email, home: asked, wantsOpening } = parsed.data;
  const home = asked && (await findAskedHome(base.counties, asked));
  await refuseWhenBusy(base);
  const now = base.now.toISOString();
  const statements = [
    base.db
      .prepare(
        `INSERT INTO reminders (id, email, wants_opening, created_at, language) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (email) DO UPDATE SET
           wants_opening = max(wants_opening, excluded.wants_opening), language = excluded.language`,
      )
      .bind(crypto.randomUUID(), email, wantsOpening ? 1 : 0, now, language),
  ];
  if (home) {
    statements.push(
      base.db
        .prepare(
          `INSERT INTO reminder_homes (reminder_id, county, account, address, tax_year)
           SELECT id, ?2, ?3, ?4, ?5 FROM reminders r
           WHERE email = ?1 AND (SELECT count(*) FROM reminder_homes WHERE reminder_id = r.id) < ${MOST_HOMES}
           ON CONFLICT DO NOTHING`,
        )
        .bind(email, home.county, home.account, home.address, home.taxYear),
    );
  }
  await base.db.batch(statements);
  await sendFirstEmail(base, email);
}

async function refuseWhenBusy({ db, now }: Base): Promise<void> {
  const row = await db
    .prepare('SELECT count(*) AS sent FROM reminders WHERE emailed_at > ?')
    .bind(new Date(now.getTime() - DAY_MS).toISOString())
    .first<{ sent: number }>();
  if ((row?.sent ?? 0) >= MOST_FIRST_EMAILS_A_DAY) {
    throw new AppError('limit_reached', 'A lot of people asked today. Try again tomorrow.');
  }
}

/** One link covers the whole list, so asking about several homes in a row sends one email. */
async function sendFirstEmail(base: Base, email: string): Promise<void> {
  const { db, now, settings } = base;
  const taken = await db
    .prepare(
      `UPDATE reminders SET emailed_at = ?1 WHERE email = ?2 AND (emailed_at IS NULL OR emailed_at <= ?3)
       RETURNING id, confirmed_at AS confirmedAt, language`,
    )
    .bind(now.toISOString(), email, new Date(now.getTime() - REST_BETWEEN_EMAILS_MS).toISOString())
    .first<{ id: string; confirmedAt: string | null; language: Language }>();
  if (!taken) return;
  const list = await readList(db, taken.id);
  const isConfirmed = taken.confirmedAt !== null;
  try {
    const letter = { id: taken.id, to: email, isConfirmed, appUrl: settings.appUrl };
    await base.sendEmail(inLanguage(taken.language, () => firstEmail(list, letter)));
  } catch (error) {
    console.error(error);
    await db.prepare('UPDATE reminders SET emailed_at = NULL WHERE id = ?').bind(taken.id).run();
    throw new AppError('unavailable', "We couldn't send the email. Try again in a few minutes.");
  }
}

async function readList(db: D1Database, id: string): Promise<ReminderList> {
  const row = await db
    .prepare(
      `SELECT wants_opening AS wantsOpening,
              (SELECT json_group_array(address ORDER BY address)
               FROM reminder_homes WHERE reminder_id = r.id) AS homes
       FROM reminders r WHERE id = ?`,
    )
    .bind(id)
    .first<{ wantsOpening: number; homes: string }>();
  if (!row) {
    throw new AppError('not_found', 'This link has run out. If you still want an email from us, ask again.');
  }
  return { homes: JSON.parse(row.homes) as string[], wantsOpening: row.wantsOpening === 1 };
}

/** Opening the link in the first email is the yes. After that, the same link shows the list. */
export async function confirmReminder({ db, now }: Base, id: string): Promise<ReminderList> {
  await db
    .prepare('UPDATE reminders SET confirmed_at = ? WHERE id = ? AND confirmed_at IS NULL')
    .bind(now.toISOString(), id)
    .run();
  return readList(db, id);
}

export async function dropReminder(db: D1Database, id: string): Promise<void> {
  await db.prepare('DELETE FROM reminders WHERE id = ?').bind(id).run();
}

export async function forgetUnconfirmed(db: D1Database, now: Date): Promise<void> {
  await db
    .prepare('DELETE FROM reminders WHERE confirmed_at IS NULL AND created_at <= ?')
    .bind(new Date(now.getTime() - DAYS_TO_CONFIRM * DAY_MS).toISOString())
    .run();
}

interface DueReminder {
  id: string;
  email: string;
  language: Language;
  wantsOpening: number;
  /** Homes whose county has new values. */
  homes: string;
}

/** Writes to a few of the people whose day has come. Runs every hour, and the rest get their turn later. */
export async function sendDueReminders(base: Base): Promise<void> {
  if (!takesReminders(base.settings)) return;
  const rolls = await readRolls(base.counties);
  const isOpen = base.settings.people === null;
  const { results } = await base.db
    .prepare(
      `SELECT * FROM (
         SELECT r.id, r.email, r.language, r.wants_opening AS wantsOpening, r.emailed_at,
                (SELECT json_group_array(json_object('county', h.county, 'account', h.account, 'address', h.address))
                 FROM reminder_homes h JOIN json_each(?1) roll
                   ON roll.value ->> 'county' = h.county AND roll.value ->> 'taxYear' > h.tax_year
                 WHERE h.reminder_id = r.id) AS homes
         FROM reminders r WHERE r.confirmed_at IS NOT NULL)
       WHERE homes <> '[]' OR (wantsOpening = 1 AND ?2)
       ORDER BY emailed_at LIMIT ${MOST_REMINDERS_PER_RUN}`,
    )
    .bind(JSON.stringify(rolls), isOpen ? 1 : 0)
    .all<DueReminder>();
  const failures: unknown[] = [];
  for (const due of results) {
    try {
      await remind(base, due, isOpen);
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length > 0) throw new AggregateError(failures, 'Some reminders were not sent');
}

/** Goes to the back of the line first, so that an address that always fails doesn't hold up the others. */
async function remind(base: Base, reminder: DueReminder, isOpen: boolean) {
  const { id, email, language, homes, wantsOpening } = reminder;
  await base.db
    .prepare('UPDATE reminders SET emailed_at = ? WHERE id = ?')
    .bind(base.now.toISOString(), id)
    .run();
  const due = JSON.parse(homes) as Omit<AskedHome, 'taxYear'>[];
  const willHearMore = wantsOpening === 1 && !isOpen;
  await base.sendEmail(await letterFor(base, due, { id, to: email, isOpen, willHearMore }, language));
  await base.db.batch([
    ...due.map(({ county, account }) =>
      base.db
        .prepare('DELETE FROM reminder_homes WHERE reminder_id = ? AND county = ? AND account = ?')
        .bind(id, county, account),
    ),
    base.db.prepare('UPDATE reminders SET wants_opening = 0 WHERE id = ? AND ?').bind(id, isOpen ? 1 : 0),
    base.db
      .prepare(
        `DELETE FROM reminders WHERE id = ? AND wants_opening = 0
           AND NOT EXISTS (SELECT 1 FROM reminder_homes WHERE reminder_id = reminders.id)`,
      )
      .bind(id),
  ]);
}

async function letterFor(
  { counties, now, settings: { appUrl } }: Base,
  homes: Omit<AskedHome, 'taxYear'>[],
  to: { id: string; to: string; isOpen: boolean; willHearMore: boolean },
  language: Language,
): Promise<EmailMessage> {
  if (homes.length === 0) return inLanguage(language, () => openingEmail({ ...to, appUrl }));
  const news = await Promise.all(
    homes.map(async ({ county, account, address }): Promise<HomeNews> => {
      const checked = await checkAddress(counties, { county, account }, now);
      return {
        address,
        county: COUNTIES[county].name,
        answer: checked.kind === 'answer' ? checked.answer : null,
      };
    }),
  );
  const today = now.toISOString().slice(0, 10);
  return inLanguage(language, () => valuesEmail(news, { ...to, appUrl, today }));
}
