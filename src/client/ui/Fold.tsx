import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { bringsFiles } from '../dragged.ts';
import { Icon } from './Icon.tsx';
import './fold.css';

/** After this, or once somebody does something, a page stays where it is. */
const MS_TO_SETTLE = 3000;
const TOUCHES = ['pointerdown', 'wheel', 'touchstart', 'keydown'] as const;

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
  const { hash, key } = useLocation();
  const answerId = useId();
  useEffect(() => {
    if (!hash) return;
    const go = () => {
      const target = details.current?.querySelector(`#${CSS.escape(hash.slice(1))}`);
      if (!target) return;
      setOpen(true);
      requestAnimationFrame(() => target.scrollIntoView());
    };
    go();
    // What is above it may still be loading, and would push it out of sight.
    const watcher = new MutationObserver(go);
    watcher.observe(document.body, { childList: true, subtree: true });
    const stop = () => watcher.disconnect();
    const timer = setTimeout(stop, MS_TO_SETTLE);
    for (const touch of TOUCHES) window.addEventListener(touch, stop, { once: true, passive: true });
    return () => {
      stop();
      clearTimeout(timer);
      for (const touch of TOUCHES) window.removeEventListener(touch, stop);
    };
  }, [hash, key]);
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
