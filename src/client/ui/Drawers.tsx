import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { bringsFiles } from '../dragged.ts';
import './drawers.css';
import { Standing } from './Shelf.tsx';
import './shelf.css';
import type { ThingName } from './thing-names.ts';
import { useHashTarget } from './useHashTarget.ts';

export interface Drawer {
  thing: ThingName;
  label: string;
  note?: string;
  isLit?: boolean;
  /** Such as for something that somebody came here to do. */
  isOpenAtFirst?: boolean;
  /** Opens when somebody drags files over the page, because it takes them and says how that went. */
  takesFiles?: boolean;
  inside: ReactNode;
}

/** Things on a shelf that open right here, one at a time. A link to something in one opens it. */
export function Drawers({ drawers }: { drawers: Drawer[] }) {
  const all = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(() => drawers.find(({ isOpenAtFirst }) => isOpenAtFirst)?.label ?? null);
  const id = useId();
  const forFiles = drawers.find(({ takesFiles }) => takesFiles)?.label;
  useHashTarget(all, (target) => {
    setOpen(target.closest<HTMLElement>('[data-drawer]')?.dataset.drawer ?? null);
  });
  useEffect(() => {
    if (!forFiles) return;
    const show = (event: DragEvent) => {
      if (bringsFiles(event, all.current)) setOpen(forFiles);
    };
    window.addEventListener('dragenter', show);
    return () => window.removeEventListener('dragenter', show);
  }, [forFiles]);
  return (
    <div className="drawers" ref={all}>
      <ul className="shelf">
        {drawers.map(({ thing, label, note = '', isLit = false }, i) => (
          <li key={label}>
            <button
              type="button"
              className="on-shelf"
              aria-expanded={open === label}
              aria-controls={`${id}-${i}`}
              onClick={() => setOpen(open === label ? null : label)}
            >
              <Standing thing={thing} label={label} note={note} isLit={isLit} />
            </button>
          </li>
        ))}
      </ul>
      {drawers.map(({ label, inside }, i) => (
        <section
          key={label}
          id={`${id}-${i}`}
          className="drawer"
          aria-label={label}
          data-drawer={label}
          hidden={open !== label}
        >
          {inside}
        </section>
      ))}
    </div>
  );
}
