import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { FileContent } from '../src/server/files.ts';
import { smallPhoto } from '../src/server/small-photos.ts';
import { photoOf } from './samples.ts';

describe('the small version of a photo', () => {
  it('is left out when it can’t be stored, so that the photo itself is shown', async () => {
    // #given
    const id = crypto.randomUUID();
    const bytes = await photoOf(800, 600);
    await env.FILES.put(id, bytes);
    const body = await env.FILES.get(id);
    if (!body) throw new Error('The photo is missing');
    const photo = new FileContent(
      { id, name: 'Kitchen.png', contentType: 'image/png', sizeBytes: bytes.length },
      body,
    );
    const full = { get: async () => null, put: () => Promise.reject(new Error('Try again')) };

    // #when
    const small = await smallPhoto(
      { IMAGES: env.IMAGES, DB: env.DB, FILES: full as unknown as R2Bucket },
      photo,
    );

    // #then
    expect(small).toBeNull();
  });
});
