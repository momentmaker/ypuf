import { Link } from 'react-router';
import { t } from '../../shared/translate.ts';
import { useAction } from '../data.ts';
import { forgetJustDone, type JustDone, useJustDone } from '../just-done.ts';
import { Problem } from './Field.tsx';
import { Icon } from './Icon.tsx';
import './just-done.css';

/** Says what was done, with a way back, for a few seconds. */
export function JustDoneNote() {
  const done = useJustDone();
  const undo = useAction(async (what: JustDone) => {
    await what.undo?.();
    forgetJustDone(what);
  });
  return (
    <div className="just-done" role="status">
      {done && (
        <div className="just-done-note">
          <p>{done.words}</p>
          {done.undo && (
            <button
              type="button"
              className="text-button"
              disabled={undo.isBusy}
              onClick={() => undo.run(done)}
            >
              {undo.isBusy ? t`One moment…` : t`Undo`}
            </button>
          )}
          {done.to !== undefined && (
            <Link
              to={done.to}
              className="text-button"
              onClick={() => forgetJustDone(done)}
            >{t`Open it`}</Link>
          )}
          <button type="button" className="just-done-close" onClick={() => forgetJustDone(done)}>
            <Icon name="close" size={18} />
            <span className="unseen">{t`Close`}</span>
          </button>
          <Problem error={undo.error} />
        </div>
      )}
    </div>
  );
}
