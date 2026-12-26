import type { Paper } from '../shared/papers/paper.ts';
import { photosIn } from '../shared/papers/walk.ts';
import { AppError } from './errors.ts';
import { detectType } from './files.ts';
import { printPhoto } from './small-photos.ts';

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

interface Needed {
  isDemo: boolean;
  /** Before a paper goes out. Once everyone has signed, it has to be finished, whatever is gone by then. */
  needsAll?: boolean;
}

/** Every photo on a paper, by its id. Leaves out the ones that are gone or damaged. */
export async function photosFor(
  env: PhotoEnv,
  paper: Paper,
  { isDemo, needsAll = false }: Needed,
): Promise<Map<string, Uint8Array>> {
  const photos = new Map<string, Uint8Array>();
  const ids = photosIn(paper);
  let total = 0;
  for (let i = 0; i < ids.length; i += AT_ONCE) {
    await Promise.all(
      ids.slice(i, i + AT_ONCE).map(async (id) => {
        // The demo's pictures are small already.
        const bytes = (isDemo ? null : await printPhoto(env, id)) ?? (await originalOf(env, id));
        if (!bytes) return;
        photos.set(id, bytes);
        total += bytes.length;
      }),
    );
    if (total > MOST_BYTES) {
      throw new AppError('unavailable', 'These photos are too big for one PDF right now. Try again later.');
    }
  }
  if (needsAll && photos.size < ids.length) throw cannotOpen(paper, photos);
  return photos;
}

function cannotOpen({ blocks }: Paper, found: ReadonlyMap<string, unknown>): AppError {
  const room = blocks.flatMap((block) =>
    block.kind === 'photos' && block.photos.some(({ id }) => !found.has(id)) ? [block.room] : [],
  )[0];
  return new AppError('invalid_input', `A photo of “${room}” can’t be opened. Delete it, or take it again.`);
}
