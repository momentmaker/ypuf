import type { Paper } from '../shared/papers/paper.ts';
import { photosIn } from '../shared/papers/walk.ts';
import { AppError } from './errors.ts';
import { detectType } from './files.ts';
import { photoForPaper } from './small-photos.ts';

const AT_ONCE = 6;
/** What still fits into an email, and into the memory that drawing a PDF may take. */
const MOST_BYTES = 15 * 1024 * 1024;

type PhotoEnv = Pick<Env, 'FILES' | 'IMAGES' | 'DB'>;

/** The photo itself, for when no smaller one can be made. A PDF can't hold any other kind. */
async function originalOf({ FILES }: PhotoEnv, fileId: string): Promise<Uint8Array | null> {
  const photo = await FILES.get(fileId);
  if (!photo) return null;
  const bytes = new Uint8Array(await photo.arrayBuffer());
  return ['image/jpeg', 'image/png'].includes(detectType(bytes) ?? '') ? bytes : null;
}

/** Every photo on a paper, by its id. Leaves out the ones that are gone or can't be read. */
export async function photosFor(
  env: PhotoEnv,
  paper: Paper,
  { isDemo }: { isDemo: boolean },
): Promise<Map<string, Uint8Array>> {
  const photos = new Map<string, Uint8Array>();
  const ids = photosIn(paper);
  let total = 0;
  let isAsSmallAsCanBe = true;
  const smaller = (id: string) => photoForPaper(env, id);
  const asItIs = async (id: string) => {
    const bytes = await originalOf(env, id);
    if (bytes) isAsSmallAsCanBe = false;
    return bytes;
  };
  for (let i = 0; i < ids.length; i += AT_ONCE) {
    await Promise.all(
      ids.slice(i, i + AT_ONCE).map(async (id) => {
        // The demo's pictures are small already.
        const bytes = isDemo
          ? ((await asItIs(id)) ?? (await smaller(id)))
          : ((await smaller(id)) ?? (await asItIs(id)));
        if (!bytes) return;
        photos.set(id, bytes);
        total += bytes.length;
      }),
    );
    if (total > MOST_BYTES) throw tooBig(isAsSmallAsCanBe);
  }
  return photos;
}

const tooBig = (isAsSmallAsCanBe: boolean) =>
  isAsSmallAsCanBe
    ? new AppError(
        'invalid_input',
        'Together, these photos are too big for one PDF. Delete the ones that show the same thing.',
      )
    : new AppError('unavailable', 'These photos are too big for one PDF right now. Try again later.');
