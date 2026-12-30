import type { ReactNode } from 'react';
import { litPages } from '../lit-pages.ts';
import { useHomes } from '../properties.ts';
import { MAP } from './places.ts';
import { PageOnShelf, Shelf } from './Shelf.tsx';
import './everything-map.css';

interface EverythingMapProps {
  /** What stands before the pages. */
  children?: ReactNode;
  onOpen?: () => void;
}

/** Every page as its drawing. */
export function EverythingMap({ children, onOpen }: EverythingMapProps) {
  const { homes, mailbox } = useHomes();
  const lit = litPages(homes, mailbox);
  return (
    <div className="everything-map">
      {children}
      {MAP.map(({ title, pages }) => (
        <section key={title}>
          <h3>{title}</h3>
          <Shelf>
            {pages.map((page) => (
              <PageOnShelf key={page} page={page} isLit={lit.has(page)} {...(onOpen && { onOpen })} />
            ))}
          </Shelf>
        </section>
      ))}
    </div>
  );
}
