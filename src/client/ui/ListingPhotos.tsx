import type { ListingDetail, ListingPhoto } from '../../shared/records.ts';
import { op, upload } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { movePhoto } from '../listings.ts';
import { Problem } from './Field.tsx';
import { ACCEPTED_PHOTOS, FilePicker } from './FilePicker.tsx';
import { FileThumb, fileUrl } from './FileThumb.tsx';
import { Section } from './Section.tsx';

export function ListingPhotos({ listing, canWrite }: { listing: ListingDetail; canWrite: boolean }) {
  const { id: listingId, clusterId, propertyId, photos } = listing;
  const { data: files } = useRead('list_files', { clusterId, propertyId, kind: 'photo', limit: 500 });
  const ids = photos.map(({ id }) => id);
  const arrange = useAction((photoIds: string[]) => op('update_listing', { listingId, photoIds }));
  const add = useAction(async (picked: File[]) => {
    const added = await Promise.all(
      picked.map((file) => upload(file, { clusterId, propertyId, kind: 'photo' })),
    );
    await op('update_listing', { listingId, photoIds: [...ids, ...added.map(({ id }) => id)] });
  });
  const others = files?.filter(
    ({ id, propertyId: at, contentType }) =>
      at === propertyId && contentType.startsWith('image/') && !ids.includes(id),
  );
  return (
    <Section
      id="listing-photos"
      title="Photos"
      action={
        canWrite && (
          <FilePicker
            className="text-button"
            accept={ACCEPTED_PHOTOS}
            isBusy={add.isBusy}
            isMultiple
            onPick={add.run}
          >
            Add photos
          </FilePicker>
        )
      }
    >
      <Problem error={add.error ?? arrange.error} />
      {photos.length === 0 && (
        <p className="nothing">
          None yet. Put the front of the home first. Then the kitchen, the bath, and each bedroom.
        </p>
      )}
      <ol className="gallery">
        {photos.map((photo, i) => (
          <li key={photo.id}>
            <Photo photo={photo} label={i === 0 ? `First: ${photo.name}` : photo.name} />
            {canWrite && (
              <span className="row-actions">
                <PhotoButton
                  words="Earlier"
                  photo={photo}
                  isOff={arrange.isBusy || i === 0}
                  onClick={() => arrange.run(movePhoto(photos, photo.id, -1))}
                />
                <PhotoButton
                  words="Later"
                  photo={photo}
                  isOff={arrange.isBusy || i === photos.length - 1}
                  onClick={() => arrange.run(movePhoto(photos, photo.id, 1))}
                />
                <PhotoButton
                  words="Leave out"
                  photo={photo}
                  isOff={arrange.isBusy}
                  onClick={() => arrange.run(ids.filter((id) => id !== photo.id))}
                />
              </span>
            )}
          </li>
        ))}
      </ol>
      {canWrite && others && others.length > 0 && (
        <details className="more">
          <summary>Other photos of this property</summary>
          <ul className="gallery">
            {others.map((photo) => (
              <li key={photo.id}>
                <Photo photo={photo} label={photo.name} />
                <span className="row-actions">
                  <PhotoButton
                    words="Use it"
                    photo={photo}
                    isOff={arrange.isBusy}
                    onClick={() => arrange.run([...ids, photo.id])}
                  />
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Section>
  );
}

function Photo({ photo, label }: { photo: ListingPhoto; label: string }) {
  return (
    <a href={fileUrl(photo.id)} target="_blank" rel="noreferrer">
      <FileThumb file={{ ...photo, kind: 'photo' }} />
      <span>{label}</span>
    </a>
  );
}

interface PhotoButtonProps {
  words: string;
  photo: ListingPhoto;
  isOff: boolean;
  onClick: () => void;
}

function PhotoButton({ words, photo, isOff, onClick }: PhotoButtonProps) {
  return (
    <button
      type="button"
      className="text-button quiet"
      disabled={isOff}
      aria-label={`${words}: ${photo.name}`}
      onClick={onClick}
    >
      {words}
    </button>
  );
}
