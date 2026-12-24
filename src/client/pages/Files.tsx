import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { dayName, dayOf, fileSize, localDate } from '../../shared/format.ts';
import { FILE_KINDS, type FileKind, type ListedFile } from '../../shared/records.ts';
import { useAccount, useRole, useWritableClusters } from '../account.tsx';
import { op, upload } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { usePropertyNames } from '../properties.ts';
import { Confirm } from '../ui/Confirm.tsx';
import type { PropertyChoice } from '../ui/ExpenseInputs.tsx';
import { Problem } from '../ui/Field.tsx';
import { FilePicker } from '../ui/FilePicker.tsx';
import { FileThumb, fileUrl } from '../ui/FileThumb.tsx';
import { Page } from '../ui/Shell.tsx';

const PAGE_SIZE = 100;
const MOST_ROWS = 500;

const KINDS: Record<FileKind, string> = {
  receipt: 'Receipts',
  photo: 'Photos',
  document: 'Papers',
};

export function FilesPage() {
  const { clusters } = useAccount();
  const canAdd = useWritableClusters().length > 0;
  const [params, setParams] = useSearchParams();
  const [limit, setLimit] = useState(PAGE_SIZE);
  const cluster = clusters.find(({ id }) => id === params.get('cluster')) ?? clusters[0];
  const { canWrite } = useRole(cluster?.id);
  const properties = usePropertyNames(cluster?.id ?? '') ?? [];
  const kind = FILE_KINDS.find((one) => one === params.get('kind'));
  const property = params.get('property') ?? '';
  const { data: files, error } = useRead(
    'list_files',
    cluster
      ? {
          clusterId: cluster.id,
          limit,
          ...(kind ? { kind } : {}),
          ...(property ? { propertyId: property } : {}),
        }
      : null,
  );
  const add = useAction(async (picked: File[]) => {
    if (!cluster) return;
    for (const file of picked) {
      await upload(file, {
        clusterId: cluster.id,
        kind: kind ?? (file.type === 'application/pdf' ? 'document' : 'photo'),
        ...(property ? { propertyId: property } : {}),
      });
    }
  });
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
    <Page title="Files">
      <div className="toolbar">
        {clusters.length > 1 && (
          <select
            aria-label="Cluster"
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
          aria-label="Kind"
          className="input"
          value={kind ?? ''}
          onChange={(event) => filterBy('kind', event.target.value)}
        >
          <option value="">Everything</option>
          {FILE_KINDS.map((one) => (
            <option key={one} value={one}>
              {KINDS[one]}
            </option>
          ))}
        </select>
        <select
          aria-label="Property"
          className="input"
          value={property}
          onChange={(event) => filterBy('property', event.target.value)}
        >
          <option value="">All properties</option>
          {properties.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        {canAdd && canWrite && (
          <FilePicker className="button quiet last" isBusy={add.isBusy} isMultiple onPick={add.run}>
            Add files
          </FilePicker>
        )}
      </div>
      <Problem error={add.error ?? error} />
      {files?.length === 0 && (
        <p className="nothing">
          {kind || property
            ? 'Nothing matches.'
            : 'Receipts, leases, photos, and tax notices live here once you add them.'}
        </p>
      )}
      <ul className="rows files">
        {files?.map((file) => (
          <FileRow key={file.id} file={file} properties={properties} canWrite={canWrite} />
        ))}
      </ul>
      {files?.length === limit && limit < MOST_ROWS && (
        <p className="nothing">
          <button type="button" className="button quiet" onClick={() => setLimit(MOST_ROWS)}>
            Show more
          </button>
        </p>
      )}
    </Page>
  );
}

interface FileRowProps {
  file: ListedFile;
  properties: PropertyChoice[];
  canWrite: boolean;
}

function FileRow({ file, properties, canWrite }: FileRowProps) {
  const today = localDate(new Date());
  const canMove = canWrite && file.kind !== 'receipt';
  const move = useAction((propertyId: string) => op('update_file', { fileId: file.id, propertyId }));
  return (
    <li className="row file-row">
      <a href={fileUrl(file.id)} target="_blank" rel="noreferrer" className="grow file">
        <FileThumb file={file} />
        <span>
          <span className="name">{file.name}</span>
          {!canMove && <span className="soft">{file.belongsTo ?? 'Not filed yet'}</span>}
        </span>
      </a>
      <span className="soft file-facts">
        {dayName(dayOf(file.createdAt), today)}, {fileSize(file.sizeBytes)}
      </span>
      {canWrite && (
        <span className="row-actions">
          {canMove && (
            <select
              className="input"
              aria-label={`Property for ${file.name}`}
              value={file.propertyId ?? ''}
              disabled={move.isBusy}
              onChange={(event) => move.run(event.target.value)}
            >
              <option value="" disabled>
                Which property?
              </option>
              {properties.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          )}
          <Confirm
            label="Delete"
            isQuiet
            question="Delete this file?"
            yes="Delete it"
            onYes={() => op('delete_file', { fileId: file.id })}
          >
            {file.name} will be gone for good.
          </Confirm>
        </span>
      )}
      <Problem error={move.error} />
    </li>
  );
}
