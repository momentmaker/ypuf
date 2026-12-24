import { downloadZip } from 'client-zip';
import type { ListingDetail, ListingPhoto } from '../shared/records.ts';
import type { AccountContext } from './context.ts';
import { execute } from './execute.ts';
import { safeName } from './export.ts';
import { type ContentType, FILE_TYPES } from './files.ts';

/** Numbered, so that a computer lists them in the order they go on the site. */
function nameFor(photo: ListingPhoto, position: number): string {
  const extension = `.${FILE_TYPES[photo.contentType as ContentType]}`;
  const base = safeName(photo.name.replace(/\.[a-z0-9]{2,5}$/i, ''));
  return `${String(position + 1).padStart(2, '0')} ${base}${extension}`;
}

export async function downloadListingPhotos(ctx: AccountContext, listingId: string): Promise<Response> {
  const { photos } = (await execute(ctx, 'get_listing', { listingId })) as ListingDetail;

  async function* contents() {
    for (const [position, photo] of photos.entries()) {
      const stored = await ctx.files.get(photo.id);
      if (stored) yield { name: nameFor(photo, position), input: stored.body, size: stored.size };
      else console.error(`File ${photo.id} is in the database but not in storage`);
    }
  }

  return new Response(downloadZip(contents()).body, {
    headers: {
      'content-type': 'application/zip',
      'content-disposition': 'attachment; filename="listing-photos.zip"',
    },
  });
}
