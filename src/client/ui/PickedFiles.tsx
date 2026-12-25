import { type FileRecord, MOST_IN_ZIP } from '../../shared/records.ts';
import { plural, t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import { useAction } from '../data.ts';
import { deleteFiles } from '../deleted.ts';
import { aFewAtATime } from '../many.ts';
import type { Picking } from '../picking.ts';
import { usePropertyNames } from '../properties.ts';
import { Problem } from './Field.tsx';
import './picked-files.css';

interface PickedFilesProps {
  clusterId: string;
  picking: Picking<FileRecord>;
}

const zipUrl = (files: readonly FileRecord[]) => `/api/files.zip?ids=${files.map(({ id }) => id).join(',')}`;

async function moveTo(files: readonly FileRecord[], propertyId: string): Promise<void> {
  const outcomes = await aFewAtATime(files, ({ id: fileId }) => op('update_file', { fileId, propertyId }));
  const failure = outcomes.find((one) => one.status === 'rejected');
  if (failure) throw failure.reason;
}

/** What can be done with all of them at once. Stays at the bottom of the screen. */
export function PickedFiles({ clusterId, picking }: PickedFilesProps) {
  const { picked, all, stop } = picking;
  const properties = usePropertyNames(clusterId) ?? [];
  const remove = useAction(() => deleteFiles(picked));
  const move = useAction((propertyId: string) => moveTo(picked, propertyId));
  const isBusy = remove.isBusy || move.isBusy;
  const isNone = picked.length === 0;
  // A receipt belongs to its expense, and that one has the property.
  const canMove = picked.every(({ kind }) => kind !== 'receipt') && properties.length > 1;
  const isTooMany = picked.length > MOST_IN_ZIP;
  return (
    <div className="save-bar picked-files">
      <p role="status">{isNone ? t`Tap the ones you want` : t`${plural(picked.length, 'file')} picked`}</p>
      <button type="button" className="text-button quiet" onClick={all}>{t`Pick all`}</button>
      <span className="picked-actions">
        {canMove && !isNone && (
          <select
            className="input"
            aria-label={t`Move to`}
            value=""
            disabled={isBusy}
            onChange={async (event) => {
              if (await move.run(event.target.value)) stop();
            }}
          >
            <option value="" disabled>{t`Move to…`}</option>
            {properties.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        )}
        {!isNone && !isTooMany && (
          <a className="button quiet" href={zipUrl(picked)} download>{t`Download`}</a>
        )}
        {!isNone && (
          <button
            type="button"
            className="button quiet"
            disabled={isBusy}
            onClick={async () => {
              if (await remove.run()) stop();
            }}
          >
            {remove.isBusy ? t`One moment…` : t`Delete`}
          </button>
        )}
        <button type="button" className="button" onClick={stop}>{t`Done`}</button>
      </span>
      {isTooMany && <p className="hint">{t`Up to ${MOST_IN_ZIP} at a time can be downloaded.`}</p>}
      <Problem error={remove.error ?? move.error} />
    </div>
  );
}
