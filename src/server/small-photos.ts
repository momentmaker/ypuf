import { FileContent, smallOf } from './files.ts';

const SIDE = 640;

type SmallPhotoEnv = Pick<Env, 'FILES' | 'IMAGES' | 'DB'>;

/**
 * For a page full of photos. Kept beside the photo, so that Cloudflare makes each one once: it makes only
 * 5,000 a month for free, and reading receipts needs those, too.
 *
 * Null when there is none, such as for a damaged photo, when this month's free share is used up, or when two
 * people open the same new photo at once. By then the photo itself may have been read to its end.
 */
export async function smallPhoto(env: SmallPhotoEnv, photo: FileContent): Promise<FileContent | null> {
  try {
    return await findOrMake(env, photo);
  } catch (error) {
    console.warn('A photo stayed as big as it was', error instanceof Error ? error.message : 'unknown');
    return null;
  }
}

async function findOrMake(
  { FILES, IMAGES, DB }: SmallPhotoEnv,
  { file, body }: FileContent,
): Promise<FileContent | null> {
  const key = smallOf(file.id);
  const kept = await FILES.get(key);
  if (kept) {
    await body.body.cancel();
    return asSmall(file, kept);
  }
  const made = await IMAGES.input(body.body)
    .transform({ width: SIDE, height: SIDE, fit: 'scale-down' })
    .output({ format: 'image/webp', quality: 80 });
  await FILES.put(key, await made.response().arrayBuffer(), { httpMetadata: { contentType: 'image/webp' } });
  const stillThere = await DB.prepare(
    'SELECT 1 FROM files WHERE id = ?1 UNION ALL SELECT 1 FROM trashed_files WHERE id = ?1',
  )
    .bind(file.id)
    .first();
  if (!stillThere) await FILES.delete(key);
  const small = await FILES.get(key);
  return small && asSmall(file, small);
}

const asSmall = (file: FileContent['file'], small: R2ObjectBody): FileContent =>
  new FileContent({ ...file, contentType: 'image/webp', sizeBytes: small.size }, small);
