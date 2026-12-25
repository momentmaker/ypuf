import { type ReactNode, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { t } from '../../shared/translate.ts';
import { useAction } from '../data.ts';
import { Problem } from './Field.tsx';

interface ConfirmProps {
  /** The words on the button that asks. */
  label: string;
  question: string;
  /** What is lost. */
  children: ReactNode;
  yes: string;
  no?: string;
  /** For a list, where a red word on every row would be the loudest thing on the page. */
  isQuiet?: boolean;
  onYes: () => Promise<unknown>;
}

/** Only for what cannot be undone. The question is outside whatever the button is in, so it always looks the same. */
export function Confirm(props: ConfirmProps) {
  const { label, question, children, yes, no = t`Keep it`, isQuiet = false, onYes } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const action = useAction(onYes);
  const close = () => {
    action.clearError();
    dialog.current?.close();
  };
  return (
    <>
      <button
        type="button"
        className={`text-button ${isQuiet ? 'quiet' : 'danger'}`}
        onClick={() => dialog.current?.showModal()}
      >
        {label}
      </button>
      {createPortal(
        <dialog
          ref={dialog}
          className="dialog"
          aria-labelledby={titleId}
          // React hands these on to a dialog around this one, which would close with it or act on its keys.
          onClose={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
        >
          <h2 id={titleId}>{question}</h2>
          <p>{children}</p>
          <Problem error={action.error} />
          <div className="choices">
            <button
              type="button"
              className="button danger"
              disabled={action.isBusy}
              onClick={async () => {
                if (await action.run()) close();
              }}
            >
              {action.isBusy ? t`One moment…` : yes}
            </button>
            <button type="button" className="text-button" onClick={close}>
              {no}
            </button>
          </div>
        </dialog>,
        document.body,
      )}
    </>
  );
}
