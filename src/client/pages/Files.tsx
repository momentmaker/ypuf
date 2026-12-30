import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { dayName, dayOf, localDate } from '../../shared/format.ts';
import { FILE_KINDS, type FileKind, type ListedFile } from '../../shared/records.ts';
import { plural, say, t } from '../../shared/translate.ts';
import { useRole } from '../account.tsx';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { photosHeading } from '../headings.ts';
import { photosByHome } from '../photo-wall.ts';
import { type Picking, usePicking } from '../picking.ts';
import { onlyId, useHomes, usePropertyNames } from '../properties.ts';
import { ClusterSelect, useChosenCluster } from '../ui/ClusterSelect.tsx';
import { DeletedFiles } from '../ui/DeletedFiles.tsx';
import { DeleteFile } from '../ui/DeleteFile.tsx';
import { DropFiles } from '../ui/DropFiles.tsx';
import type { PropertyChoice } from '../ui/ExpenseInputs.tsx';
import { Problem } from '../ui/Field.tsx';
import { FilePicker } from '../ui/FilePicker.tsx';
import { FileShelf } from '../ui/FileShelf.tsx';
import { FileThumb, fileUrl } from '../ui/FileThumb.tsx';
import { Fold, Folds } from '../ui/Fold.tsx';
import { NotLoaded } from '../ui/NotLoaded.tsx';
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

interface Files {
  clusterId: string;
  files: ListedFile[] | undefined;
  properties: PropertyChoice[];
  canWrite: boolean;
  /** Undefined when all of them are here. */
  onMore: (() => void) | undefined;
}

export function FilesPage() {
  const cluster = useChosenCluster();
  if (cluster) return <Photos key={cluster.id} clusterId={cluster.id} />;
  return (
    <Page title={t`Photos`}>
      <p>{t`Nothing is shared with you yet.`}</p>
    </Page>
  );
}

function Photos({ clusterId }: { clusterId: string }) {
  const [params, setParams] = useSearchParams();
  const [limits, setLimits] = useState<Partial<Record<FileKind, number>>>({});
  const { canWrite } = useRole(clusterId);
  const properties = usePropertyNames(clusterId) ?? [];
  const { error: homesError } = useHomes();
  const asked = params.get('kind');
  const property = params.get('property') ?? '';
  const limitOf = (kind: FileKind) => limits[kind] ?? PAGE_SIZE;
  const inputFor = (kind: FileKind) => ({
    clusterId,
    kind,
    limit: limitOf(kind),
    ...(property ? { propertyId: property } : {}),
  });
  const reads = {
    photo: useRead('list_files', inputFor('photo')),
    document: useRead('list_files', inputFor('document')),
    receipt: useRead('list_files', inputFor('receipt')),
  };
  const add = useUploads((file) => {
    const kind = FILE_KINDS.find((one) => one === asked) ?? kindOf(file);
    // A receipt waits in the mailbox until somebody files it.
    const propertyId = property || (kind === 'receipt' ? '' : onlyId(properties));
    return { clusterId, kind, ...(propertyId ? { propertyId } : {}) };
  });
  const hasMore = (kind: FileKind) => reads[kind].data?.length === limitOf(kind);
  const filesFor = (kind: FileKind): Files => ({
    clusterId,
    files: reads[kind].data,
    properties,
    canWrite,
    onMore:
      hasMore(kind) && limitOf(kind) < MOST_ROWS
        ? () => setLimits((now) => ({ ...now, [kind]: MOST_ROWS }))
        : undefined,
  });
  const countOf = (kind: FileKind, one: string): string | null => {
    const count = reads[kind].data?.length;
    if (count === undefined) return null;
    if (count === 0) return t`None yet`;
    return hasMore(kind) ? t`More than ${plural(count, one)}` : plural(count, one);
  };
  const photos = reads.photo.data;
  return (
    <Page title={t`Photos`} heading={photos && photosHeading(photos.length, hasMore('photo'))}>
      <div className="toolbar">
        <ClusterSelect value={clusterId} />
        {properties.length > 1 && (
          <select
            aria-label={t`Property`}
            className="input"
            value={property}
            onChange={({ target: { value } }) =>
              setParams(
                (now) => {
                  if (value) now.set('property', value);
                  else now.delete('property');
                  return now;
                },
                { replace: true },
              )
            }
          >
            <option value="">{t`All properties`}</option>
            {properties.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        )}
        {canWrite && (
          <FilePicker
            className="button quiet last"
            isBusy={add.isBusy}
            busyWords={add.words}
            isMultiple
            onPick={add.run}
          >{t`Add files`}</FilePicker>
        )}
      </div>
      {canWrite && (
        <DropFiles
          where={properties.find(({ id }) => id === property)?.name ?? t`Photos and files`}
          isBusy={add.isBusy}
          onDrop={add.run}
        />
      )}
      <Problem error={add.error} />
      <NotLoaded reads={[...Object.values(reads), { error: homesError }]} />
      {photos?.length === 0 && (
        <p className="nothing">{t`Before and after, inside and out. They help when somebody asks later.`}</p>
      )}
      <Wall {...filesFor('photo')} />
      <div className="after-section">
        <Folds>
          <Fold title={t`Papers`} answer={countOf('document', 'paper')} isOpenAtFirst={asked === 'document'}>
            <FileRows {...filesFor('document')} />
          </Fold>
          <Fold
            title={t`Receipts`}
            answer={countOf('receipt', 'receipt')}
            isOpenAtFirst={asked === 'receipt'}
          >
            <FileRows {...filesFor('receipt')} />
          </Fold>
          {canWrite && (
            <Fold
              title={t`Deleted`}
              answer={t`They can come back for 30 days`}
              isOpenAtFirst={asked === DELETED}
            >
              <DeletedFiles clusterId={clusterId} />
            </Fold>
          )}
        </Folds>
      </div>
    </Page>
  );
}

/** Photos, home by home. */
function Wall({ clusterId, files, properties, canWrite, onMore }: Files) {
  const picking = usePicking<ListedFile>(files ?? []);
  if (!files || files.length === 0) return null;
  const homes = photosByHome(files, properties);
  return (
    <>
      <PickSeveral picking={picking} count={files.length} canWrite={canWrite} />
      {homes.map(({ key, name, photos }) => (
        <section key={key} className="section">
          {(homes.length > 1 || key === 'loose') && <h2 className="section-head">{name}</h2>}
          <FileShelf files={photos} canWrite={canWrite} picking={picking} />
        </section>
      ))}
      <Ending clusterId={clusterId} picking={picking} onMore={onMore} />
    </>
  );
}

function FileRows({ clusterId, files, properties, canWrite, onMore }: Files) {
  const [openId, setOpenId] = useState<string | null>(null);
  const picking = usePicking<ListedFile>(files ?? []);
  if (!files) return null;
  return (
    <>
      <PickSeveral picking={picking} count={files.length} canWrite={canWrite} />
      <ul className="rows files">
        {files.map((file) => (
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
      {openId !== null && (
        <PhotoViewer
          photos={files.filter(isPicture)}
          startAt={openId}
          canWrite={canWrite}
          onClose={() => setOpenId(null)}
        />
      )}
      <Ending clusterId={clusterId} picking={picking} onMore={onMore} />
    </>
  );
}

interface PickSeveralProps {
  picking: Picking<ListedFile>;
  count: number;
  canWrite: boolean;
}

function PickSeveral({ picking, count, canWrite }: PickSeveralProps) {
  if (!canWrite || count === 0 || picking.isOn) return null;
  return (
    <p className="pick-several">
      <button type="button" className="text-button" onClick={picking.start}>{t`Pick several`}</button>
    </p>
  );
}

function Ending({
  clusterId,
  picking,
  onMore,
}: { picking: Picking<ListedFile> } & Pick<Files, 'clusterId' | 'onMore'>) {
  return (
    <>
      {picking.isOn && <PickedFiles clusterId={clusterId} picking={picking} />}
      {onMore && (
        <p className="nothing">
          <button type="button" className="button quiet" onClick={onMore}>{t`Show more`}</button>
        </p>
      )}
    </>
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
  const isLost = canWrite && file.kind !== 'receipt' && file.propertyId === null;
  const move = useAction((propertyId: string) => op('update_file', { fileId: file.id, propertyId }));
  const [isRenaming, setRenaming] = useState(false);
  const day = dayName(dayOf(file.createdAt), today);
  const about = (
    <>
      <FileThumb file={file} />
      <span>
        <span className="name">{file.name}</span>
        <span className="soft">
          {file.belongsTo ? `${belongsToWords(file.belongsTo)}, ${day}` : t`Not filed yet`}
        </span>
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
      {canWrite && (
        <span className="row-actions">
          {isLost && (
            <select
              className="input"
              aria-label={t`Property for ${file.name}`}
              value=""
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
