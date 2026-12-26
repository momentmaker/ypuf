import { dayName, dayOf, fileSize, localDate } from '../../shared/format.ts';
import { DAYS_DELETED_FILES_STAY, type DeletedFile } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { putBack } from '../deleted.ts';
import { Confirm } from './Confirm.tsx';
import { Problem } from './Field.tsx';
import { FileThumb } from './FileThumb.tsx';

/** What somebody deleted, for as long as it can come back. */
export function DeletedFiles({ clusterId }: { clusterId: string }) {
  const { data: files, error } = useRead('list_deleted_files', { clusterId });
  return (
    <>
      <p className="nothing">
        {t`Deleted files wait here for ${DAYS_DELETED_FILES_STAY} days and take no room. When you need the room, the oldest go first.`}
      </p>
      <Problem error={error} />
      {files?.length === 0 && <p className="nothing">{t`Nothing was deleted.`}</p>}
      <ul className="rows files">
        {files?.map((file) => (
          <Row key={file.id} clusterId={clusterId} file={file} />
        ))}
      </ul>
      {files && files.length > 1 && (
        <p className="after">
          <Confirm
            label={t`Delete all of them for good`}
            isQuiet
            question={t`Delete them for good?`}
            yes={t`Delete them`}
            no={t`Keep them`}
            onYes={() => op('delete_files_for_good', { clusterId, fileIds: files.map(({ id }) => id) })}
          >
            {t`Nobody can bring these ${files.length} files back.`} {ON_PAPER}
          </Confirm>
        </p>
      )}
    </>
  );
}

/** The tenants can still open it there. */
const ON_PAPER = t`If your tenants are asked to sign for a photo now, it stays on that paper. To stop that, take the paper back.`;

function Row({ clusterId, file }: { clusterId: string; file: DeletedFile }) {
  const { id, name, deletedAt, goneAt, sizeBytes } = file;
  const back = useAction(() => putBack(clusterId, [id]));
  const today = localDate(new Date());
  const day = (moment: string) => dayName(dayOf(moment), today);
  return (
    <li className="row file-row">
      <span className="grow file">
        <FileThumb file={file} isDeleted />
        <span>
          <span className="name">{name}</span>
          <span className="soft">{t`Deleted ${day(deletedAt)}, gone on ${day(goneAt)}`}</span>
        </span>
      </span>
      <span className="soft file-facts">{fileSize(sizeBytes)}</span>
      <span className="row-actions">
        <button type="button" className="text-button" disabled={back.isBusy} onClick={() => back.run()}>
          {back.isBusy ? t`One moment…` : t`Put it back`}
          <span className="unseen"> {name}</span>
        </button>
        <Confirm
          label={t`Delete for good`}
          isQuiet
          question={t`Delete this file for good?`}
          yes={t`Delete it`}
          onYes={() => op('delete_files_for_good', { clusterId, fileIds: [id] })}
        >
          {t`Nobody can bring ${name} back.`} {file.contentType !== 'application/pdf' && ON_PAPER}
        </Confirm>
      </span>
      <Problem error={back.error} />
    </li>
  );
}
