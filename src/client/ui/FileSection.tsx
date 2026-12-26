import type { ReactNode } from 'react';
import type { FileRecord } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import type { ApiError, UploadOptions } from '../api.ts';
import { usePicking } from '../picking.ts';
import { useUploads } from '../uploads.ts';
import { DropFiles } from './DropFiles.tsx';
import { Problem } from './Field.tsx';
import { FilePicker } from './FilePicker.tsx';
import { FileShelf } from './FileShelf.tsx';
import { PickedFiles } from './PickedFiles.tsx';
import { Section } from './Section.tsx';
import './file-section.css';

interface FileSectionProps {
  id?: string;
  title: string;
  clusterId: string;
  /** Undefined while they load. */
  files: readonly FileRecord[] | undefined;
  error: ApiError | undefined;
  canWrite: boolean;
  addWords: string;
  /** Where a new one goes. */
  about: (file: File) => UploadOptions;
  /** Stands there when there are none. */
  children: ReactNode;
}

/** The photos and papers of one thing: to look at, to add to, and to clear out. */
export function FileSection(props: FileSectionProps) {
  const { id, title, clusterId, files, error, canWrite, addWords, about, children } = props;
  const add = useUploads(about);
  const picking = usePicking(files ?? []);
  return (
    <Section
      {...(id && { id })}
      title={title}
      action={
        canWrite && (
          <span className="head-actions">
            {files && files.length > 1 && !picking.isOn && (
              <button
                type="button"
                className="text-button quiet"
                onClick={picking.start}
              >{t`Pick several`}</button>
            )}
            <FilePicker
              className="text-button"
              isBusy={add.isBusy}
              busyWords={add.words}
              isMultiple
              onPick={add.run}
            >
              {addWords}
            </FilePicker>
          </span>
        )
      }
    >
      <Problem error={add.error ?? error} />
      {canWrite && <DropFiles where={title} isBusy={add.isBusy} onDrop={add.run} />}
      {files?.length === 0 && <p className="nothing">{children}</p>}
      {files && <FileShelf files={files} canWrite={canWrite} picking={picking} />}
      {picking.isOn && <PickedFiles clusterId={clusterId} picking={picking} />}
    </Section>
  );
}
