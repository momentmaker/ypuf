import { FileContent, smallOf } from './files.ts';

const SIDE = 640;

/**
 * For a page full of photos. Kept beside the photo, so that Cloudflare makes each one once: it makes only
 * 5,000 a month for free, and reading receipts needs those, too.
 *
 * Null when there is none, such as for a damaged photo, or when this month's free share is used up.
 * By then the photo itself may have been read to its end.
 */
export async function smallPhoto(
  { FILES, IMAGES, DB }: Pick<Env, 'FILES' | 'IMAGES' | 'DB'>,
  { file, body }: FileContent,
): Promise<FileContent | null> {
  const key = smallOf(file.id);
  const kept = await FILES.get(key);
  if (kept) {
    await body.body.cancel();
    return asSmall(file, kept);
  }
  const made = await makeSmall(IMAGES, body.body);
  if (!made) return null;
  await FILES.put(key, made, { httpMetadata: { contentType: 'image/webp' } });
  const stillThere = await DB.prepare('SELECT 1 FROM files WHERE id = ?').bind(file.id).first();
  if (!stillThere) await FILES.delete(key);
  const small = await FILES.get(key);
  return small && asSmall(file, small);
}

const asSmall = (file: FileContent['file'], small: R2ObjectBody): FileContent =>
  new FileContent({ ...file, contentType: 'image/webp', sizeBytes: small.size }, small);

async function makeSmall(
  images: ImagesBinding,
  photo: ReadableStream<Uint8Array>,
): Promise<ArrayBuffer | null> {
  try {
    const small = await images
      .input(photo)
      .transform({ width: SIDE, height: SIDE, fit: 'scale-down' })
      .output({ format: 'image/webp', quality: 80 });
    return await small.response().arrayBuffer();
  } catch (error) {
    console.warn('A photo stayed as big as it was', error instanceof Error ? error.message : 'unknown');
    return null;
  }
}
