import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { bringsFiles } from '../dragged.ts';
import { Icon } from './Icon.tsx';
import './fold.css';
import { useHashTarget } from './useHashTarget.ts';

interface FoldProps {
  title: string;
  /** What somebody would open it for. Null while that loads. */
  answer: string | null;
  /** Open from the start, such as for something that somebody came here to do. */
  isOpenAtFirst?: boolean;
  /** Opens when somebody drags files over the page, because it takes them and says how that went. */
  takesFiles?: boolean;
  children: ReactNode;
}

/** A part of a page that says its answer while it's closed. A link to something in it opens it. */
export function Fold({ title, answer, isOpenAtFirst = false, takesFiles = false, children }: FoldProps) {
  const details = useRef<HTMLDetailsElement>(null);
  const [isOpen, setOpen] = useState(isOpenAtFirst);
  const answerId = useId();
  useHashTarget(details, () => setOpen(true));
  useEffect(() => {
    if (!takesFiles) return;
    const open = (event: DragEvent) => {
      if (bringsFiles(event, details.current)) setOpen(true);
    };
    window.addEventListener('dragenter', open);
    return () => window.removeEventListener('dragenter', open);
  }, [takesFiles]);
  return (
    <details
      ref={details}
      className="fold"
      open={isOpen}
      onToggle={(event) => event.target === details.current && setOpen(event.currentTarget.open)}
    >
      <summary aria-describedby={answerId}>
        <h2>{title}</h2>
        <span className="fold-answer" id={answerId}>
          {answer}
        </span>
        <Icon name="forward" size={18} />
      </summary>
      <div className="fold-inside">{children}</div>
    </details>
  );
}

export const Folds = ({ children }: { children: ReactNode }) => <div className="folds">{children}</div>;
