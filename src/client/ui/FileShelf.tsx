import { useState } from 'react';
import { dayName, dayOf, fileSize, localDate } from '../../shared/format.ts';
import type { FileRecord } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import { splitName } from '../file-names.ts';
import { Confirm } from './Confirm.tsx';
import { FileThumb, fileUrl } from './FileThumb.tsx';
import { PhotoViewer } from './PhotoViewer.tsx';
import { RenameFile } from './RenameFile.tsx';
import './file-shelf.css';

type Shelved = Pick<FileRecord, 'id' | 'kind' | 'name' | 'contentType' | 'sizeBytes' | 'createdAt'>;

const isPicture = ({ contentType }: Pick<Shelved, 'contentType'>): boolean =>
  contentType.startsWith('image/');

/** Photos to look through, and papers below them. */
export function FileShelf({ files, canWrite }: { files: readonly Shelved[]; canWrite: boolean }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const photos = files.filter(isPicture);
  const papers = files.filter((file) => !isPicture(file));
  return (
    <>
      {photos.length > 0 && (
        <ul className="photo-wall">
          {photos.map((photo) => (
            <li key={photo.id}>
              <button type="button" onClick={() => setOpenId(photo.id)}>
                <FileThumb file={photo} />
                <span className="photo-name">{splitName(photo.name).words}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {papers.length > 0 && (
        <ul className="rows paper-rows">
          {papers.map((paper) => (
            <PaperRow key={paper.id} paper={paper} canWrite={canWrite} />
          ))}
        </ul>
      )}
      {openId !== null && (
        <PhotoViewer photos={photos} startAt={openId} canWrite={canWrite} onClose={() => setOpenId(null)} />
      )}
    </>
  );
}

function PaperRow({ paper, canWrite }: { paper: Shelved; canWrite: boolean }) {
  const [isRenaming, setRenaming] = useState(false);
  const { id, name, createdAt, sizeBytes } = paper;
  if (isRenaming) {
    return (
      <li className="row">
        <RenameFile file={paper} onDone={() => setRenaming(false)} />
      </li>
    );
  }
  return (
    <li className="row">
      <a href={fileUrl(id)} target="_blank" rel="noreferrer" className="grow file">
        <FileThumb file={paper} />
        <span>
          <span className="name">{name}</span>
          <span className="soft">
            {dayName(dayOf(createdAt), localDate(new Date()))}, {fileSize(sizeBytes)}
          </span>
        </span>
      </a>
      {canWrite && (
        <span className="row-actions">
          <button type="button" className="text-button quiet" onClick={() => setRenaming(true)}>
            {t`Rename`}
            <span className="unseen"> {name}</span>
          </button>
          <Confirm
            label={t`Delete`}
            isQuiet
            question={t`Delete this file?`}
            yes={t`Delete it`}
            onYes={() => op('delete_file', { fileId: id })}
          >
            {t`${name} will be gone for good.`}
          </Confirm>
        </span>
      )}
    </li>
  );
}
