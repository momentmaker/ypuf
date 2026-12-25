import type { ReactNode } from 'react';
import type { FileRecord } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { useAction } from '../data.ts';
import { deleteFiles } from '../deleted.ts';
import { Problem } from './Field.tsx';

interface DeleteFileProps {
  file: Pick<FileRecord, 'id' | 'clusterId' | 'name'>;
  children?: ReactNode;
}

/** Deletes at once, because Undo is right there and the file waits under Deleted. */
export function DeleteFile({ file, children = t`Delete` }: DeleteFileProps) {
  const remove = useAction(() => deleteFiles([file]));
  return (
    <>
      <button
        type="button"
        className="text-button quiet"
        disabled={remove.isBusy}
        onClick={() => remove.run()}
      >
        {remove.isBusy ? t`One moment…` : children}
        <span className="unseen"> {file.name}</span>
      </button>
      <Problem error={remove.error} />
    </>
  );
}
