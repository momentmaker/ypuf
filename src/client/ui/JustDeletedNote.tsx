import { t } from '../../shared/translate.ts';
import { useAction } from '../data.ts';
import { forgetJustDeleted, putBack, useJustDeleted } from '../deleted.ts';
import { Problem } from './Field.tsx';
import { Icon } from './Icon.tsx';
import './just-deleted.css';

/** Says what was deleted, with a way back, for a few seconds. After that it's under Deleted in Files. */
export function JustDeletedNote() {
  const deleted = useJustDeleted();
  const undo = useAction(putBack);
  return (
    <div className="just-deleted" role="status">
      {deleted && (
        <div className="just-deleted-note">
          <p>{deleted.words}</p>
          <button
            type="button"
            className="text-button"
            disabled={undo.isBusy}
            onClick={() => undo.run(deleted.clusterId, deleted.fileIds)}
          >
            {undo.isBusy ? t`One moment…` : t`Undo`}
          </button>
          <button type="button" className="just-deleted-close" onClick={forgetJustDeleted}>
            <Icon name="close" size={18} />
            <span className="unseen">{t`Close`}</span>
          </button>
          <Problem error={undo.error} />
        </div>
      )}
    </div>
  );
}
