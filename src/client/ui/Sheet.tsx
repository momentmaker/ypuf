import { type ReactNode, type RefObject, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { t } from '../../shared/translate.ts';
import { Icon } from './Icon.tsx';
import './sheet.css';

interface SheetProps {
  title: string;
  isOpen: boolean;
  onClose: () => void;
  className?: string;
  /** What to start with, instead of the button that closes it. */
  startAt?: RefObject<HTMLElement | null>;
  children: ReactNode;
}

/** Something to look at without leaving the page: over it on a computer, from the bottom on a phone. */
export function Sheet({ title, isOpen, onClose, className = '', startAt, children }: SheetProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (isOpen && !dialog.current?.open) {
      dialog.current?.showModal();
      startAt?.current?.focus();
    }
    if (!isOpen) dialog.current?.close();
  }, [isOpen, startAt]);
  return createPortal(
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes a dialog by itself.
    <dialog
      ref={dialog}
      className={`sheet-over ${className}`}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => event.target === dialog.current && onClose()}
    >
      <div className="sheet-inside">
        <div className="sheet-top">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="sheet-close" onClick={onClose}>
            <Icon name="close" />
            <span className="unseen">{t`Close`}</span>
          </button>
        </div>
        {isOpen && children}
      </div>
    </dialog>,
    document.body,
  );
}
