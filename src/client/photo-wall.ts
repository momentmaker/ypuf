import type { FileRecord } from '../shared/records.ts';
import { t } from '../shared/translate.ts';

interface HomePhotos<Photo> {
  key: string;
  name: string;
  photos: Photo[];
}

/** In the order of the homes. The last ones are of homes that aren't on the list, and then what nobody has filed. */
export function photosByHome<Photo extends Pick<FileRecord, 'propertyId'>>(
  photos: Photo[],
  homes: { id: string; name: string }[],
): HomePhotos<Photo>[] {
  const isKnown = (id: string) => homes.some((home) => home.id === id);
  return [
    ...homes.map(({ id, name }) => ({
      key: id,
      name,
      photos: photos.filter(({ propertyId }) => propertyId === id),
    })),
    {
      key: 'others',
      name: t`Other photos`,
      photos: photos.filter(({ propertyId }) => propertyId !== null && !isKnown(propertyId)),
    },
    { key: 'loose', name: t`Not filed yet`, photos: photos.filter(({ propertyId }) => propertyId === null) },
  ].filter(({ photos: here }) => here.length > 0);
}
