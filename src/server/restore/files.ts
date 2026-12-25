import { canRead, findBackup, unlock } from '../backup.ts';
import { BucketProblem, type OpenBucket, openBucket } from '../bucket.ts';
import type { AccountContext } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import { MAX_FILE_BYTES, noRoomLeft, type StoredFile, typeOf } from '../files.ts';

interface FileToCome {
  id: string;
  kind: string;
  name: string;
  path: string;
  folder: string | null;
  sizeBytes: number;
}

/** Files whose records are back, and that this person may still add to. */
export const COMING_FROM = `
  FROM files_to_come c
  JOIN memberships m ON m.cluster_id = c.cluster_id AND m.user_id = c.account_id AND m.role IN ('manager', 'admin')
  WHERE c.account_id = ?1`;

async function findFile({ db, actor }: AccountContext, fileId: string): Promise<FileToCome> {
  const file = await db
    .prepare(
      `SELECT c.id, c.kind, c.name, c.path, c.folder, c.size_bytes AS sizeBytes ${COMING_FROM} AND c.id = ?2`,
    )
    .bind(actor.userId, fileId)
    .first<FileToCome>();
  if (!file) throw notFound('file');
  return file;
}

/** Takes the bytes of one file whose record was put back, and adds it to the books. */
export async function receiveFileToCome(
  ctx: AccountContext,
  fileId: string,
  bytes: Uint8Array,
): Promise<StoredFile> {
  const { id, kind, name, sizeBytes } = await findFile(ctx, fileId);
  if (bytes.length !== sizeBytes) {
    throw new AppError('invalid_input', 'This isn’t the file that the backup had.');
  }
  const file: StoredFile = { id, name, contentType: typeOf(bytes, kind), sizeBytes };
  await ctx.files.put(id, bytes, { httpMetadata: { contentType: file.contentType } });
  if (!(await addToBooks(ctx, file))) {
    await ctx.files.delete(id);
    throw noRoomLeft();
  }
  return file;
}

/** False when there is no room for it. A file that arrived twice is there, too. */
async function addToBooks(
  { db, actor, settings }: AccountContext,
  { id, contentType, sizeBytes }: StoredFile,
): Promise<boolean> {
  const outcomes = await db.batch<{ id: string }>([
    db
      .prepare(
        `INSERT INTO files (id, cluster_id, account_id, property_id, expense_id, repair_id, lease_id, moment, room, kind,
                            name, emailed_by, created_at, content_type, size_bytes)
         SELECT id, cluster_id, account_id, property_id, expense_id, repair_id, lease_id, moment, room, kind,
                name, emailed_by, created_at, ?3, ?4
         FROM files_to_come WHERE id = ?1 AND account_id = ?2
           AND (SELECT COALESCE(sum(size_bytes), 0) FROM files WHERE account_id = ?2) + ?4 <= ?5`,
      )
      .bind(id, actor.userId, contentType, sizeBytes, settings.storageLimitBytes),
    db
      .prepare(
        `INSERT INTO listing_photos (listing_id, file_id, cluster_id, position)
         SELECT l.id, c.id, c.cluster_id, value ->> '$.position'
         FROM files_to_come c, json_each(c.listings_json) JOIN listings l ON l.id = value ->> '$.listing_id'
         WHERE c.id = ?1 AND l.cluster_id = c.cluster_id AND EXISTS (SELECT 1 FROM files WHERE id = ?1)`,
      )
      .bind(id),
    db
      .prepare(
        `UPDATE equipment SET photo_id = ?1
         WHERE photo_id IS NULL AND EXISTS (SELECT 1 FROM files WHERE id = ?1)
           AND id IN (SELECT value FROM files_to_come c, json_each(c.equipment_json)
                      WHERE c.id = ?1 AND c.cluster_id = equipment.cluster_id)`,
      )
      .bind(id),
    db
      .prepare(
        `UPDATE signings SET file_id = ?1
         WHERE file_id IS NULL AND EXISTS (SELECT 1 FROM files WHERE id = ?1)
           AND id = (SELECT signing_id FROM files_to_come c WHERE c.id = ?1 AND c.cluster_id = signings.cluster_id)`,
      )
      .bind(id),
    db
      .prepare(
        `UPDATE signings SET sent_file_id = ?1
         WHERE sent_file_id IS NULL AND EXISTS (SELECT 1 FROM files WHERE id = ?1)
           AND id = (SELECT sent_signing_id FROM files_to_come c
                     WHERE c.id = ?1 AND c.cluster_id = signings.cluster_id)`,
      )
      .bind(id),
    db
      .prepare(
        `UPDATE own_papers SET file_id = ?1
         WHERE file_id IS NULL AND EXISTS (SELECT 1 FROM files WHERE id = ?1)
           AND id = (SELECT own_paper_id FROM files_to_come c
                     WHERE c.id = ?1 AND c.cluster_id = own_papers.cluster_id)`,
      )
      .bind(id),
    db
      .prepare('DELETE FROM files_to_come WHERE id = ?1 AND EXISTS (SELECT 1 FROM files WHERE id = ?1)')
      .bind(id),
    db.prepare('SELECT id FROM files WHERE id = ?').bind(id),
  ]);
  return outcomes.at(-1)?.results.length === 1;
}

/** Storage may refuse to say that a file is missing. It sounds just like a key that can't read anything. */
async function readFrom(
  bucket: OpenBucket,
  folder: string,
  path: string,
): Promise<Uint8Array<ArrayBuffer> | null> {
  try {
    return await bucket.get(`${folder}/${path}`, MAX_FILE_BYTES);
  } catch (error) {
    const isAboutKey = error instanceof BucketProblem && error.kind === 'bucket';
    if (isAboutKey && (await canRead(bucket, folder))) return null;
    throw error;
  }
}

/** Gets one file from the bucket that the weekly backup sent it to. */
export async function fetchFileToCome(ctx: AccountContext, fileId: string): Promise<StoredFile> {
  const { path, folder } = await findFile(ctx, fileId);
  const backup = await findBackup(ctx);
  if (!backup || folder === null) {
    throw new AppError('conflict', 'Connect the bucket with your backup first.');
  }
  try {
    const bucket = openBucket(ctx.sendToBucket, await unlock(ctx, backup));
    const bytes = await readFrom(bucket, folder, path);
    if (!bytes) throw notFound('file');
    return await receiveFileToCome(ctx, fileId, bytes);
  } catch (error) {
    throw error instanceof BucketProblem ? new AppError('unavailable', error.message) : error;
  }
}
