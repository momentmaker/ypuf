import { MS_PER_DAY } from '../shared/dates.ts';
import { takenOn } from '../shared/photo-date.ts';
import { DAYS_DELETED_FILES_STAY } from '../shared/records.ts';
import type { AccountContext } from './context.ts';
import { AppError } from './errors.ts';
import type { Change } from './operation.ts';
import { applyChange } from './run.ts';

export const MAX_FILE_BYTES = 20 * 1024 * 1024;

export const FILE_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'application/pdf': 'pdf',
} as const;

export type ContentType = keyof typeof FILE_TYPES;

const HEIC_BRANDS = ['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'mif1', 'msf1'];
/** Storage deletes up to 1,000 things at once, and each photo can have three smaller versions with it. */
const SWEEP_BATCH = 1000 / 4;

/** Where the small version of a photo is stored. */
export const smallOf = (fileId: string): string => `small/${fileId}`;
/** And the one for a PDF. */
export const printOf = (fileId: string): string => `print/${fileId}`;
/** For a paper that goes out to be signed, where many photos have to fit into one email. */
export const paperOf = (fileId: string): string => `paper/${fileId}`;

export interface StoredFile {
  id: string;
  name: string;
  contentType: ContentType;
  sizeBytes: number;
}

/** An operation returns this to hand back the file itself instead of JSON. */
export class FileContent {
  readonly file: StoredFile;
  readonly body: R2ObjectBody;

  constructor(file: StoredFile, body: R2ObjectBody) {
    this.file = file;
    this.body = body;
  }
}

/** Goes by the bytes, because the sender chooses the name and the declared type. */
export function detectType(bytes: Uint8Array): ContentType | null {
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes[0] === 0x89 && ascii(1, 8) === 'PNG\r\n\x1a\n') return 'image/png';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (ascii(4, 8) === 'ftyp' && HEIC_BRANDS.includes(ascii(8, 12))) return 'image/heic';
  if (ascii(0, 5) === '%PDF-') return 'application/pdf';
  return null;
}

/** Refuses anything that a file of this kind can't be. */
export function typeOf(bytes: Uint8Array, kind: string): ContentType {
  const contentType = detectType(bytes);
  if (!contentType) {
    throw new AppError('invalid_input', 'Send a photo (JPEG, PNG, WebP, or HEIC) or a PDF.');
  }
  if (kind === 'photo' && contentType === 'application/pdf') {
    throw new AppError('invalid_input', 'That is a PDF. Send a photo (JPEG, PNG, WebP, or HEIC).');
  }
  return contentType;
}

export const noRoomLeft = () =>
  new AppError('limit_reached', 'There is no room left for this file. Delete some files to make room.');

export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Buffer.from(digest).toString('hex');
}

export async function storageUsed(db: D1Database, accountId: string): Promise<number> {
  const row = await db
    .prepare('SELECT COALESCE(sum(size_bytes), 0) AS bytes FROM files WHERE account_id = ?')
    .bind(accountId)
    .first<{ bytes: number }>();
  return row?.bytes ?? 0;
}

interface UploadLink {
  clusterId: string;
  userId: string;
  agentName: string | null;
  propertyId: string | null;
  expenseId: string | null;
  kind: string;
  name: string;
}

const LIVE_LINK = `
  FROM upload_links l
  JOIN memberships m ON m.cluster_id = l.cluster_id AND m.user_id = l.user_id AND m.role IN ('manager', 'admin')
  WHERE l.token_hash = ? AND l.expires_at > ? AND l.used_at IS NULL`;

async function whyGone(db: D1Database, tokenHash: string): Promise<AppError> {
  const used = await db
    .prepare('SELECT 1 FROM upload_links WHERE token_hash = ? AND used_at IS NOT NULL')
    .bind(tokenHash)
    .first();
  return used
    ? new AppError('conflict', 'This upload link was already used. Ask for a new one.')
    : new AppError('not_found', 'This upload link expired. Ask for a new one.');
}

const findLink = (db: D1Database, tokenHash: string, now: string): Promise<UploadLink | null> =>
  db
    .prepare(
      `SELECT l.cluster_id AS clusterId, l.user_id AS userId, l.agent_name AS agentName,
              l.property_id AS propertyId, l.expense_id AS expenseId, l.kind, l.name ${LIVE_LINK}`,
    )
    .bind(tokenHash, now)
    .first<UploadLink>();

export async function receiveUpload(
  base: Omit<AccountContext, 'actor'>,
  token: string,
  body: ReadableStream<Uint8Array> | null,
): Promise<StoredFile> {
  const tokenHash = await hashToken(token);
  const now = base.now.toISOString();
  const link = await findLink(base.db, tokenHash, now);
  if (!link) throw await whyGone(base.db, tokenHash);

  const bytes = await readUpTo(body, MAX_FILE_BYTES);
  const contentType = typeOf(bytes, link.kind);
  const { storageLimitBytes } = base.settings;
  if ((await storageUsed(base.db, link.userId)) + bytes.length > storageLimitBytes) throw noRoomLeft();

  const file: StoredFile = { id: crypto.randomUUID(), name: link.name, contentType, sizeBytes: bytes.length };
  const ctx = { ...base, actor: { userId: link.userId, agentName: link.agentName, canWrite: true } };
  const change: Change<null> = {
    statements: [
      base.db
        .prepare(
          `INSERT INTO files
             (id, cluster_id, account_id, property_id, expense_id, repair_id, lease_id, moment, room, kind, name,
              content_type, size_bytes, created_at, taken_on)
           SELECT ?, l.cluster_id, l.user_id, l.property_id, l.expense_id, l.repair_id, l.lease_id, l.moment, l.room,
                  l.kind, l.name, ?, ?, ?, ? ${LIVE_LINK}
             AND (SELECT COALESCE(sum(size_bytes), 0) FROM files WHERE account_id = l.user_id) + ? <= ?`,
        )
        .bind(
          file.id,
          contentType,
          bytes.length,
          now,
          takenOn(bytes, base.now),
          tokenHash,
          now,
          bytes.length,
          storageLimitBytes,
        ),
      base.db
        .prepare(
          'UPDATE upload_links SET used_at = ? WHERE token_hash = ? AND EXISTS (SELECT 1 FROM files WHERE id = ?)',
        )
        .bind(now, tokenHash, file.id),
    ],
    refused: noRoomLeft(),
    summary: `Add ${link.kind} ${link.name}`,
    targetId: file.id,
    result: null,
  };
  await keepFile(base.files, file, bytes, async () => {
    try {
      await applyChange(ctx, 'create_upload', change, link.clusterId, { canBeUndone: true });
    } catch (error) {
      // A phone deletes its copy when it hears that the link was used, so that has to be true.
      const isStillGood = error !== change.refused || (await findLink(base.db, tokenHash, now)) !== null;
      throw isStillGood ? error : await whyGone(base.db, tokenHash);
    }
  });
  return file;
}

/** Stores the bytes first, so that a record never points at nothing, and removes them if `record` fails. */
export async function keepFile(
  storage: R2Bucket,
  file: StoredFile,
  bytes: Uint8Array,
  record: () => Promise<unknown>,
): Promise<void> {
  await storage.put(file.id, bytes, { httpMetadata: { contentType: file.contentType } });
  try {
    await record();
  } catch (error) {
    await storage.delete(file.id);
    throw error;
  }
}

const sizeWords = (bytes: number) => (bytes < 1024 ** 2 ? `${bytes / 1024} KB` : `${bytes / 1024 ** 2} MB`);

export async function readUpTo(
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of body ?? []) {
    size += chunk.length;
    if (size > maxBytes) {
      throw new AppError('invalid_input', `That is too big. It can be up to ${sizeWords(maxBytes)}.`);
    }
    chunks.push(chunk);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

/**
 * On a paper that somebody can still sign, or that everyone signed and that isn't finished yet. What an AI took back can
 * be out again. ?1 is the current time.
 */
const IS_ON_OPEN_PAPER = `EXISTS (
  SELECT 1 FROM signings s
  WHERE s.paper IN ('walk', 'walk_out') AND instr(s.paper_json, deleted_files.id) > 0
    AND ((s.status IN ('out', 'taken_back') AND s.expires_at > ?1)
      OR (s.status = 'out' AND NOT EXISTS (SELECT 1 FROM signers WHERE signing_id = s.id AND signed_at IS NULL))))`;

/**
 * The database forgets a file first, then this removes its bytes. Safe to run again if it is interrupted. A photo that
 * the tenants are signing for stays until that paper is over, or the signed PDF would have a hole in it.
 */
export async function sweepDeletedFiles(db: D1Database, files: R2Bucket, now: Date): Promise<void> {
  while (true) {
    const { results } = await db
      .prepare(`SELECT id FROM deleted_files WHERE NOT ${IS_ON_OPEN_PAPER} LIMIT ?2`)
      .bind(now.toISOString(), SWEEP_BATCH)
      .all<{ id: string }>();
    if (results.length === 0) return;
    const ids = results.map((row) => row.id);
    await files.delete([...ids, ...ids.map(smallOf), ...ids.map(printOf), ...ids.map(paperOf)]);
    await db
      .prepare('DELETE FROM deleted_files WHERE id IN (SELECT value FROM json_each(?))')
      .bind(JSON.stringify(ids))
      .run();
  }
}

/** After this, nobody can put them back. */
export async function forgetOldDeletedFiles(db: D1Database, now: Date): Promise<void> {
  const before = new Date(now.getTime() - DAYS_DELETED_FILES_STAY * MS_PER_DAY).toISOString();
  await db.prepare('DELETE FROM trashed_files WHERE deleted_at <= ?').bind(before).run();
}

/** Whether its bytes still belong to something, to something that can come back, or to a paper that is out. */
export const isKept = async (db: D1Database, fileId: string, now: Date): Promise<boolean> =>
  (await db
    .prepare(
      `SELECT 1 FROM files WHERE id = ?2 UNION ALL SELECT 1 FROM trashed_files WHERE id = ?2
       UNION ALL SELECT 1 FROM deleted_files WHERE id = ?2 AND ${IS_ON_OPEN_PAPER}`,
    )
    .bind(now.toISOString(), fileId)
    .first()) !== null;

/** Deleted files take no room from their owner. When there is too little for both, the oldest ones go. */
export const makeRoom = (db: D1Database, fileId: string, limitBytes: number): D1PreparedStatement =>
  db
    .prepare(
      `DELETE FROM trashed_files WHERE id IN (
         WITH owner AS (SELECT account_id AS id FROM trashed_files WHERE id = ?1)
         SELECT id FROM (
           SELECT id, sum(size_bytes) OVER (ORDER BY deleted_at DESC, id) AS bytes
           FROM trashed_files WHERE account_id = (SELECT id FROM owner))
         WHERE bytes > ?2 - (
           SELECT COALESCE(sum(size_bytes), 0) FROM files WHERE account_id = (SELECT id FROM owner)))`,
    )
    .bind(fileId, limitBytes);

/** A phone can be without a signal for a while before it asks again. */
const DAYS_USED_LINKS_STAY = 30;

export async function removeExpiredUploadLinks(db: D1Database, now: Date): Promise<void> {
  const longAgo = new Date(now.getTime() - DAYS_USED_LINKS_STAY * MS_PER_DAY).toISOString();
  await db
    .prepare('DELETE FROM upload_links WHERE expires_at <= ? AND (used_at IS NULL OR used_at <= ?)')
    .bind(now.toISOString(), longAgo)
    .run();
}
