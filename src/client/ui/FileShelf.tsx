import { useState } from 'react';
import { dayName, dayOf, fileSize, localDate } from '../../shared/format.ts';
import type { FileRecord } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { splitName } from '../file-names.ts';
import type { Picking } from '../picking.ts';
import { DeleteFile } from './DeleteFile.tsx';
import { FileThumb, fileUrl } from './FileThumb.tsx';
import { Icon } from './Icon.tsx';
import { PhotoViewer } from './PhotoViewer.tsx';
import { RenameFile } from './RenameFile.tsx';
import './file-shelf.css';

const isPicture = ({ contentType }: FileRecord): boolean => contentType.startsWith('image/');

interface FileShelfProps {
  files: readonly FileRecord[];
  canWrite: boolean;
  picking: Picking<FileRecord>;
}

/** Photos to look through, and papers below them. */
export function FileShelf({ files, canWrite, picking }: FileShelfProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const photos = files.filter(isPicture);
  const papers = files.filter((file) => !isPicture(file));
  return (
    <>
      {photos.length > 0 && (
        <ul className="photo-wall">
          {photos.map((photo) => (
            <li key={photo.id}>
              <button
                type="button"
                {...(picking.isOn
                  ? { 'aria-pressed': picking.has(photo.id), onClick: () => picking.toggle(photo.id) }
                  : { onClick: () => setOpenId(photo.id) })}
              >
                <FileThumb file={photo} />
                {picking.isOn && (
                  <span className="pick-mark">
                    <Icon name="check" size={18} />
                  </span>
                )}
                <span className="photo-name">{splitName(photo.name).words}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {papers.length > 0 && (
        <ul className="rows paper-rows">
          {papers.map((paper) => (
            <PaperRow key={paper.id} paper={paper} canWrite={canWrite} picking={picking} />
          ))}
        </ul>
      )}
      {openId !== null && (
        <PhotoViewer photos={photos} startAt={openId} canWrite={canWrite} onClose={() => setOpenId(null)} />
      )}
    </>
  );
}

interface PaperRowProps {
  paper: FileRecord;
  canWrite: boolean;
  picking: Picking<FileRecord>;
}

function PaperRow({ paper, canWrite, picking }: PaperRowProps) {
  const [isRenaming, setRenaming] = useState(false);
  const { id, name, createdAt, sizeBytes } = paper;
  if (isRenaming) {
    return (
      <li className="row">
        <RenameFile file={paper} onDone={() => setRenaming(false)} />
      </li>
    );
  }
  const about = (
    <>
      <FileThumb file={paper} />
      <span>
        <span className="name">{name}</span>
        <span className="soft">
          {dayName(dayOf(createdAt), localDate(new Date()))}, {fileSize(sizeBytes)}
        </span>
      </span>
    </>
  );
  if (picking.isOn) {
    return (
      <li className="row">
        <label className="grow file">
          <input type="checkbox" checked={picking.has(id)} onChange={() => picking.toggle(id)} />
          {about}
        </label>
      </li>
    );
  }
  return (
    <li className="row">
      <a href={fileUrl(id)} target="_blank" rel="noreferrer" className="grow file">
        {about}
      </a>
      {canWrite && (
        <span className="row-actions">
          <button type="button" className="text-button quiet" onClick={() => setRenaming(true)}>
            {t`Rename`}
            <span className="unseen"> {name}</span>
          </button>
          <DeleteFile file={paper} />
        </span>
      )}
    </li>
  );
}
