import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { dayName, dayOf, fileSize, localDate } from '../../shared/format.ts';
import { FILE_KINDS, type FileKind, type ListedFile } from '../../shared/records.ts';
import { say, t } from '../../shared/translate.ts';
import { useAccount, useRole, useWritableClusters } from '../account.tsx';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { type Picking, usePicking } from '../picking.ts';
import { usePropertyNames } from '../properties.ts';
import { DeletedFiles } from '../ui/DeletedFiles.tsx';
import { DeleteFile } from '../ui/DeleteFile.tsx';
import { DropFiles } from '../ui/DropFiles.tsx';
import type { PropertyChoice } from '../ui/ExpenseInputs.tsx';
import { Problem } from '../ui/Field.tsx';
import { FilePicker } from '../ui/FilePicker.tsx';
import { FileThumb, fileUrl } from '../ui/FileThumb.tsx';
import { PhotoViewer } from '../ui/PhotoViewer.tsx';
import { PickedFiles } from '../ui/PickedFiles.tsx';
import { RenameFile } from '../ui/RenameFile.tsx';
import { Page } from '../ui/Shell.tsx';
import { kindOf, useUploads } from '../uploads.ts';

const isPicture = ({ contentType }: ListedFile): boolean => contentType.startsWith('image/');

const PAGE_SIZE = 100;
const MOST_ROWS = 500;
/** Not a kind of file, but it's where people look for one. */
const DELETED = 'deleted';

const KINDS: Record<FileKind, string> = {
  receipt: t`Receipts`,
  photo: t`Photos`,
  document: t`Papers`,
};

export function FilesPage() {
  const { clusters } = useAccount();
  const canAdd = useWritableClusters().length > 0;
  const [params, setParams] = useSearchParams();
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [openId, setOpenId] = useState<string | null>(null);
  const cluster = clusters.find(({ id }) => id === params.get('cluster')) ?? clusters[0];
  const { canWrite } = useRole(cluster?.id);
  const properties = usePropertyNames(cluster?.id ?? '') ?? [];
  const kind = FILE_KINDS.find((one) => one === params.get('kind'));
  const property = params.get('property') ?? '';
  const isDeleted = canWrite && params.get('kind') === DELETED;
  const { data: files, error } = useRead(
    'list_files',
    cluster && !isDeleted
      ? {
          clusterId: cluster.id,
          limit,
          ...(kind ? { kind } : {}),
          ...(property ? { propertyId: property } : {}),
        }
      : null,
  );
  const picking = usePicking<ListedFile>(files ?? []);
  const add = useUploads((file) => ({
    clusterId: cluster?.id ?? '',
    kind: kind ?? kindOf(file),
    ...(property ? { propertyId: property } : {}),
  }));
  const filterBy = (name: string, value: string) =>
    setParams(
      (now) => {
        const next = new URLSearchParams(now);
        if (value) next.set(name, value);
        else next.delete(name);
        return next;
      },
      { replace: true },
    );
  return (
    <Page title={t`Photos and files`}>
      <div className="toolbar">
        {clusters.length > 1 && (
          <select
            aria-label={t`Cluster`}
            className="input"
            value={cluster?.id}
            onChange={(event) => setParams({ cluster: event.target.value }, { replace: true })}
          >
            {clusters.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        )}
        <select
          aria-label={t`Kind`}
          className="input"
          value={isDeleted ? DELETED : (kind ?? '')}
          onChange={(event) => filterBy('kind', event.target.value)}
        >
          <option value="">{t`Everything`}</option>
          {FILE_KINDS.map((one) => (
            <option key={one} value={one}>
              {KINDS[one]}
            </option>
          ))}
          {canWrite && <option value={DELETED}>{t`Deleted`}</option>}
        </select>
        {!isDeleted && (
          <select
            aria-label={t`Property`}
            className="input"
            value={property}
            onChange={(event) => filterBy('property', event.target.value)}
          >
            <option value="">{t`All properties`}</option>
            {properties.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        )}
        {canWrite && !isDeleted && files && files.length > 1 && !picking.isOn && (
          <button type="button" className="text-button" onClick={picking.start}>{t`Pick several`}</button>
        )}
        {canAdd && canWrite && !isDeleted && (
          <FilePicker
            className="button quiet last"
            isBusy={add.isBusy}
            busyWords={add.words}
            isMultiple
            onPick={add.run}
          >{t`Add files`}</FilePicker>
        )}
      </div>
      {isDeleted && cluster && <DeletedFiles clusterId={cluster.id} />}
      {canAdd && canWrite && !isDeleted && (
        <DropFiles
          where={properties.find(({ id }) => id === property)?.name ?? t`Photos and files`}
          isBusy={add.isBusy}
          onDrop={add.run}
        />
      )}
      <Problem error={add.error ?? error} />
      {files?.length === 0 && (
        <p className="nothing">
          {kind || property
            ? t`Nothing matches.`
            : t`Receipts, leases, photos, and tax notices live here once you add them.`}
        </p>
      )}
      <ul className="rows files">
        {files?.map((file) => (
          <FileRow
            key={file.id}
            file={file}
            properties={properties}
            canWrite={canWrite}
            picking={picking}
            {...(isPicture(file) && { onOpen: () => setOpenId(file.id) })}
          />
        ))}
      </ul>
      {picking.isOn && cluster && <PickedFiles clusterId={cluster.id} picking={picking} />}
      {openId !== null && (
        <PhotoViewer
          photos={files?.filter(isPicture) ?? []}
          startAt={openId}
          canWrite={canWrite}
          onClose={() => setOpenId(null)}
        />
      )}
      {files?.length === limit && limit < MOST_ROWS && (
        <p className="nothing">
          <button
            type="button"
            className="button quiet"
            onClick={() => setLimit(MOST_ROWS)}
          >{t`Show more`}</button>
        </p>
      )}
    </Page>
  );
}

interface FileRowProps {
  file: ListedFile;
  properties: PropertyChoice[];
  canWrite: boolean;
  picking: Picking<ListedFile>;
  /** Only for a photo, which opens right here. */
  onOpen?: () => void;
}

/** Such as "$61.27, Pecan Hardware, Supplies". The tax line comes last. */
function belongsToWords(words: string): string {
  const parts = words.split(', ');
  return [...parts.slice(0, -1), say(parts.at(-1) ?? '')].join(', ');
}

function FileRow({ file, properties, canWrite, picking, onOpen }: FileRowProps) {
  const today = localDate(new Date());
  const canMove = canWrite && file.kind !== 'receipt';
  const move = useAction((propertyId: string) => op('update_file', { fileId: file.id, propertyId }));
  const [isRenaming, setRenaming] = useState(false);
  const about = (
    <>
      <FileThumb file={file} />
      <span>
        <span className="name">{file.name}</span>
        {!canMove && (
          <span className="soft">{file.belongsTo ? belongsToWords(file.belongsTo) : t`Not filed yet`}</span>
        )}
      </span>
    </>
  );
  if (isRenaming) {
    return (
      <li className="row file-row">
        <RenameFile file={file} onDone={() => setRenaming(false)} />
      </li>
    );
  }
  if (picking.isOn) {
    return (
      <li className="row file-row">
        <label className="grow file">
          <input type="checkbox" checked={picking.has(file.id)} onChange={() => picking.toggle(file.id)} />
          {about}
        </label>
      </li>
    );
  }
  return (
    <li className="row file-row">
      {onOpen ? (
        <button type="button" className="grow file" onClick={onOpen}>
          {about}
        </button>
      ) : (
        <a href={fileUrl(file.id)} target="_blank" rel="noreferrer" className="grow file">
          {about}
        </a>
      )}
      <span className="soft file-facts">
        {dayName(dayOf(file.createdAt), today)}, {fileSize(file.sizeBytes)}
      </span>
      {canWrite && (
        <span className="row-actions">
          {canMove && (
            <select
              className="input"
              aria-label={t`Property for ${file.name}`}
              value={file.propertyId ?? ''}
              disabled={move.isBusy}
              onChange={(event) => move.run(event.target.value)}
            >
              <option value="" disabled>{t`Which property?`}</option>
              {properties.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          )}
          <button type="button" className="text-button quiet" onClick={() => setRenaming(true)}>
            {t`Rename`}
            <span className="unseen"> {file.name}</span>
          </button>
          <DeleteFile file={file} />
        </span>
      )}
      <Problem error={move.error} />
    </li>
  );
}
