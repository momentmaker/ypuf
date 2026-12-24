import { type ReactNode, useId, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';

interface DialogButtonProps {
  label: string;
  title: string;
  /** Sets how wide it is. */
  dialogClass?: string;
  /** Starts over each time the dialog opens. */
  children: (close: () => void) => ReactNode;
}

/** Opens a form in a dialog. The dialog is outside the table or form that the button is in. */
export function DialogButton({ label, title, dialogClass = '', children }: DialogButtonProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [isOpen, setOpen] = useState(false);
  const titleId = useId();
  return (
    <>
      <button
        type="button"
        className="text-button"
        onClick={() => {
          // Its first field can only take the focus once it is there.
          flushSync(() => setOpen(true));
          dialog.current?.showModal();
        }}
      >
        {label}
      </button>
      {createPortal(
        <dialog
          ref={dialog}
          className={`dialog ${dialogClass}`}
          aria-labelledby={titleId}
          onClose={() => setOpen(false)}
        >
          <h2 id={titleId}>{title}</h2>
          {isOpen && children(() => dialog.current?.close())}
        </dialog>,
        document.body,
      )}
    </>
  );
}
