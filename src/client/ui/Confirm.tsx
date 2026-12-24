import { type ReactNode, useId, useRef } from 'react';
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
  onYes: () => Promise<unknown>;
}

/** Only for what cannot be undone. */
export function Confirm({ label, question, children, yes, no = 'Keep it', onYes }: ConfirmProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const action = useAction(onYes);
  const close = () => {
    action.clearError();
    dialog.current?.close();
  };
  return (
    <>
      <button type="button" className="text-button danger" onClick={() => dialog.current?.showModal()}>
        {label}
      </button>
      <dialog ref={dialog} className="dialog" aria-labelledby={titleId}>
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
            {action.isBusy ? 'One moment…' : yes}
          </button>
          <button type="button" className="text-button" onClick={close}>
            {no}
          </button>
        </div>
      </dialog>
    </>
  );
}
