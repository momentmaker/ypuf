import { z } from 'zod';
import { placeWords } from '../shared/buildings.ts';
import { MS_PER_HOUR } from '../shared/dates.ts';
import { JOB_IDS, MOST_REPORT_PHOTOS, type ReportReceived, type ScannedSticker } from '../shared/repairs.ts';
import { known, type Language, t } from '../shared/translate.ts';
import { type AccountContext, type EmailMessage, STICKER_NAME } from './context.ts';
import { letter } from './email.ts';
import { AppError, notFound } from './errors.ts';
import { FileContent, hashToken, readUpTo, type StoredFile } from './files.ts';
import { inLanguage } from './language.ts';
import { line } from './operations/fields.ts';
import { placeOf } from './operations/leases.ts';
import { insertMany } from './operations/sql.ts';
import { tellPhones } from './phones.ts';
import { applyChange } from './run.ts';

const PHOTO_LINK_LIFETIME_MS = MS_PER_HOUR;
const MOST_REPORTS_AN_HOUR = 5;
const MOST_REPORTS_A_DAY = 10;
const MAX_REPORT_BYTES = 16 * 1024;
/** Too many reports leave no repair, and then there is nothing to add photos to. */
const WAS_REPORTED = "EXISTS (SELECT 1 FROM repairs WHERE id = value ->> '$.repair_id')";

type Base = Omit<AccountContext, 'actor'>;

export function newToken(): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url');
}

/** The same answer for a code that never existed and one that was turned off, so guessing teaches nothing. */
const notInUse = () =>
  new AppError('not_found', 'This sticker isn’t in use. Call the person you rent from instead.');

export async function readSticker(db: D1Database, token: string): Promise<ScannedSticker> {
  const sticker = await db
    .prepare(
      `SELECT p.street, p.city, p.state, p.zip, u.name AS unit, s.water_shutoff AS waterShutoff,
              s.water_photo_id AS waterPhotoId, s.breaker,
              s.gas_shutoff AS gasShutoff, s.emergency_phone AS emergencyPhone, s.emergency_notes AS emergencyNotes,
              s.trash_day AS trashDay, s.trash_notes AS trashNotes, s.wifi_name AS wifiName,
              s.wifi_password AS wifiPassword, s.parking, s.how_to_pay AS howToPay
       FROM stickers s JOIN properties p ON p.id = s.property_id LEFT JOIN units u ON u.id = s.unit_id
       WHERE s.token = ? AND s.is_on = 1`,
    )
    .bind(token)
    .first<ScannedSticker>();
  if (!sticker) throw notInUse();
  return sticker;
}

/** The photo that the owner put on this sticker, and no other one. */
export async function readWaterPhoto(
  { db, files }: Pick<Base, 'db' | 'files'>,
  token: string,
  photoId: string,
): Promise<FileContent> {
  const photo = await db
    .prepare(
      `SELECT f.id, f.content_type AS contentType, f.size_bytes AS sizeBytes
       FROM stickers s JOIN files f ON f.id = s.water_photo_id
       WHERE s.token = ? AND s.is_on = 1 AND f.id = ?`,
    )
    .bind(token, photoId)
    .first<Omit<StoredFile, 'name'>>();
  const body = photo ? await files.get(photo.id) : null;
  if (!photo || !body) throw notFound('photo');
  return new FileContent({ ...photo, name: 'Photo' }, body);
}

const Report = z.strictObject({
  title: line(120),
  details: z.string().trim().min(1).max(2000).optional(),
  /** Which kind of work, when they tapped a picture. */
  job: z.enum(JOB_IDS).optional(),
  isUrgent: z.boolean(),
  name: line(100).optional(),
  contact: line(200).optional(),
  photos: z.number().int().min(0).max(MOST_REPORT_PHOTOS),
});

type Report = z.infer<typeof Report>;

async function readReport(body: ReadableStream<Uint8Array> | null): Promise<Report> {
  const bytes = await readUpTo(body, MAX_REPORT_BYTES);
  const parsed = z
    .string()
    .transform((text, issue) => {
      try {
        return JSON.parse(text) as unknown;
      } catch {
        issue.addIssue('That is not valid JSON.');
        return z.NEVER;
      }
    })
    .pipe(Report)
    .safeParse(new TextDecoder().decode(bytes));
  if (!parsed.success) throw new AppError('invalid_input', z.prettifyError(parsed.error));
  return parsed.data;
}

interface Sender {
  stickerId: string;
  clusterId: string;
  propertyId: string;
  accountId: string;
}

/** Photos use the storage of the account the property is in, or of an admin when that person has left. */
function findSender(db: D1Database, token: string): Promise<Sender | null> {
  return db
    .prepare(
      `SELECT s.id AS stickerId, s.cluster_id AS clusterId, s.property_id AS propertyId, m.user_id AS accountId
       FROM stickers s JOIN properties p ON p.id = s.property_id
       JOIN memberships m ON m.cluster_id = s.cluster_id AND m.role IN ('manager', 'admin')
       WHERE s.token = ? AND s.is_on = 1
       ORDER BY m.user_id = p.account_id DESC, m.role = 'admin' DESC, m.created_at LIMIT 1`,
    )
    .bind(token)
    .first<Sender>();
}

interface Reader {
  id: string;
  email: string;
  language: Language;
  street: string;
  nickname: string | null;
  unit: string | null;
}

/** Tells everyone who can do something about it. */
async function tellAtOnce(
  base: Base,
  { stickerId }: Sender,
  report: Report,
  repairId: string,
): Promise<void> {
  const { results } = await base.db
    .prepare(
      `SELECT person.id, person.email, COALESCE(l.language, 'en') AS language, p.street, p.nickname, u.name AS unit
       FROM stickers s JOIN properties p ON p.id = s.property_id LEFT JOIN units u ON u.id = s.unit_id
       JOIN memberships m ON m.cluster_id = s.cluster_id AND m.role IN ('manager', 'admin')
       JOIN "user" person ON person.id = m.user_id LEFT JOIN account_languages l ON l.user_id = person.id
       WHERE s.id = ?`,
    )
    .bind(stickerId)
    .all<Reader>();
  const path = `/repairs/${repairId}`;
  const url = new URL(path, base.settings.appUrl).toString();
  const [anyone] = results;
  if (!anyone) return;
  await Promise.all([
    tellPhones(
      base,
      results.map(({ id }) => id),
      () => ({
        title: t`Can’t wait: ${known(report.title)}`,
        body: t`From ${report.name ?? t`Somebody`} at ${placeWords(placeOf(anyone))}`,
        path,
      }),
    ),
    ...results.map((reader) =>
      base.sendEmail(inLanguage(reader.language, () => cantWaitEmail(reader, report, url))).catch(notSent),
    ),
  ]);
}

const notSent = (error: unknown): void =>
  console.error(
    'An email about an urgent report did not go out',
    error instanceof Error ? error.name : 'unknown',
  );

function cantWaitEmail(reader: Reader, { title, details, name, contact }: Report, url: string): EmailMessage {
  const place = placeWords(placeOf(reader));
  const who = name ?? t`Somebody`;
  return {
    to: reader.email,
    subject: t`Can’t wait: ${known(title)} at ${place}`,
    ...letter(
      [
        t`${who} reported this at ${place}, and says that it can’t wait:`,
        t`“${known(title)}”`,
        ...(details ? [details] : []),
        ...(contact ? [t`How to reach them: ${contact}`] : []),
      ],
      { url, label: t`See it` },
    ),
  };
}

/** Takes a report from someone who is not signed in. All they have is the code on the sticker. */
export async function receiveReport(
  base: Base,
  token: string,
  body: ReadableStream<Uint8Array> | null,
): Promise<ReportReceived> {
  const sender = await findSender(base.db, token);
  if (!sender) throw notInUse();
  const report = await readReport(body);
  const { title, details, job, isUrgent, name, contact, photos } = report;
  const { db, now } = base;
  const repairId = crypto.randomUUID();
  const createdAt = now.toISOString();
  const ago = (hours: number) => new Date(now.getTime() - hours * MS_PER_HOUR).toISOString();
  const tokens = Array.from({ length: photos }, newToken);
  const links = await Promise.all(
    tokens.map(async (photoToken, i) => ({
      token_hash: await hashToken(photoToken),
      cluster_id: sender.clusterId,
      user_id: sender.accountId,
      agent_name: STICKER_NAME,
      property_id: sender.propertyId,
      repair_id: repairId,
      kind: 'photo',
      name: photos === 1 ? title : `${title} ${i + 1}`,
      expires_at: new Date(now.getTime() + PHOTO_LINK_LIFETIME_MS).toISOString(),
    })),
  );
  const ctx = { ...base, actor: { userId: sender.accountId, agentName: STICKER_NAME, canWrite: true } };
  await applyChange(
    ctx,
    'report_repair',
    {
      statements: [
        db
          .prepare(
            `INSERT INTO repairs
               (id, cluster_id, property_id, unit_id, title, details, urgency, reported_by, reported_contact,
                sticker_id, is_unseen, created_at, updated_at, job)
             SELECT ?1, s.cluster_id, s.property_id, s.unit_id, ?2, ?3, ?4, ?5, ?6, s.id, 1, ?7, ?7, ?11
             FROM stickers s
             WHERE s.token = ?8 AND s.is_on = 1
               AND (SELECT count(*) FROM repairs WHERE sticker_id = s.id AND created_at > ?9) < ${MOST_REPORTS_AN_HOUR}
               AND (SELECT count(*) FROM repairs WHERE sticker_id = s.id AND created_at > ?10) < ${MOST_REPORTS_A_DAY}`,
          )
          .bind(
            repairId,
            title,
            details ?? null,
            isUrgent ? 'urgent' : 'normal',
            name ?? null,
            contact ?? null,
            createdAt,
            token,
            ago(1),
            ago(24),
            job ?? null,
          ),
        ...(links.length === 0 ? [] : [insertMany(db, 'upload_links', links, WAS_REPORTED)]),
      ],
      refused: new AppError(
        'limit_reached',
        'Several reports already came in from this sticker. Call the person you rent from instead.',
      ),
      summary: `Add repair ${title}`,
      targetId: repairId,
      // The report counts whether or not an email goes out.
      ...(isUrgent && { afterwards: () => tellAtOnce(base, sender, report, repairId).catch(notSent) }),
      result: null,
    },
    sender.clusterId,
  );
  return {
    photoUploads: tokens.map((photoToken) =>
      new URL(`/api/uploads/${photoToken}`, base.settings.appUrl).toString(),
    ),
  };
}
