import { FileContent, isKept, paperOf, printOf, smallOf } from './files.ts';

/** A PDF can only hold a JPEG or a PNG. */
const SMALL = { side: 640, format: 'image/webp', quality: 80 } as const;
const PRINT = { side: 1000, format: 'image/jpeg', quality: 72 } as const;
/** Two of these go side by side on a page, so that is still about 245 dots an inch. */
const PAPER = { side: 800, format: 'image/jpeg', quality: 72 } as const;

type SmallPhotoEnv = Pick<Env, 'FILES' | 'IMAGES' | 'DB'>;

/**
 * For a page full of photos. Kept beside the photo, so that Cloudflare makes each one once: it makes only
 * 5,000 a month for free, and reading receipts needs those, too.
 *
 * Null when there is none, such as for a damaged photo, when this month's free share is used up, or when two
 * people open the same new photo at once. By then the photo itself may have been read to its end.
 */
export async function smallPhoto(env: SmallPhotoEnv, photo: FileContent): Promise<FileContent | null> {
  const { id } = photo.file;
  try {
    const kept = await env.FILES.get(smallOf(id));
    if (kept) await photo.body.body.cancel();
    else await make(env, id, photo.body.body, smallOf(id), SMALL);
    const small = kept ?? (await env.FILES.get(smallOf(id)));
    return small && asSmall(photo.file, small);
  } catch (error) {
    console.warn('A photo stayed as big as it was', error instanceof Error ? error.message : 'unknown');
    return null;
  }
}

/** The same for a PDF. Null when the photo is gone, or when it can't be made. */
export const printPhoto = (env: SmallPhotoEnv, fileId: string): Promise<Uint8Array | null> =>
  jpegOf(env, fileId, printOf(fileId), PRINT);

/** The same for a paper to sign. */
export const photoForPaper = (env: SmallPhotoEnv, fileId: string): Promise<Uint8Array | null> =>
  jpegOf(env, fileId, paperOf(fileId), PAPER);

async function jpegOf(
  env: SmallPhotoEnv,
  fileId: string,
  key: string,
  size: typeof PRINT | typeof PAPER,
): Promise<Uint8Array | null> {
  try {
    const kept = await env.FILES.get(key);
    if (kept) return new Uint8Array(await kept.arrayBuffer());
    const photo = await env.FILES.get(fileId);
    return photo && new Uint8Array(await make(env, fileId, photo.body, key, size));
  } catch (error) {
    console.warn('A photo is not ready for a PDF', error instanceof Error ? error.message : 'unknown');
    return null;
  }
}

async function make(
  { FILES, IMAGES, DB }: SmallPhotoEnv,
  fileId: string,
  photo: ReadableStream<Uint8Array>,
  key: string,
  { side, format, quality }: typeof SMALL | typeof PRINT | typeof PAPER,
): Promise<ArrayBuffer> {
  const made = await IMAGES.input(photo)
    .transform({ width: side, height: side, fit: 'scale-down' })
    .output({ format, quality });
  const bytes = await made.response().arrayBuffer();
  await FILES.put(key, bytes, { httpMetadata: { contentType: format } });
  if (!(await isKept(DB, fileId, new Date()))) await FILES.delete(key);
  return bytes;
}

const asSmall = (file: FileContent['file'], small: R2ObjectBody): FileContent =>
  new FileContent({ ...file, contentType: 'image/webp', sizeBytes: small.size }, small);
