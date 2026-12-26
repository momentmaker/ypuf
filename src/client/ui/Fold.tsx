import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { Icon } from './Icon.tsx';
import './fold.css';

interface FoldProps {
  title: string;
  /** What somebody would open it for. Null while that loads. */
  answer: string | null;
  /** Open from the start, such as for something that somebody came here to do. */
  isOpenAtFirst?: boolean;
  children: ReactNode;
}

/** A part of a page that says its answer while it's closed. A link to something in it opens it. */
export function Fold({ title, answer, isOpenAtFirst = false, children }: FoldProps) {
  const details = useRef<HTMLDetailsElement>(null);
  const [isOpen, setOpen] = useState(isOpenAtFirst);
  const { hash, key } = useLocation();
  const answerId = useId();
  useEffect(() => {
    const target = hash && details.current?.querySelector(`#${CSS.escape(hash.slice(1))}`);
    if (!target) return;
    setOpen(true);
    const frame = requestAnimationFrame(() => target.scrollIntoView());
    return () => cancelAnimationFrame(frame);
  }, [hash, key]);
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
