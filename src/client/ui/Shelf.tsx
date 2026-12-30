import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { t } from '../../shared/translate.ts';
import { LitWindow } from './Icon.tsx';
import { DRAWN_PAGES, type DrawnPage } from './places.ts';
import './shelf.css';
import { Thing } from './Thing.tsx';
import type { ThingName } from './thing-names.ts';

/** Things that stand next to each other on the ground. Each one leads somewhere. */
export const Shelf = ({ children }: { children: ReactNode }) => <ul className="shelf">{children}</ul>;

interface StandingProps {
  thing: ThingName;
  label: string;
  /** Two or three words about it. Empty when there is nothing to know. */
  note?: string;
  /** Something about it needs the owner now. */
  isLit?: boolean;
}

/** A drawing with its name, for whatever somebody can press. */
export function Standing({ thing, label, note = '', isLit = false }: StandingProps) {
  return (
    <>
      <span className="ground-line">
        <Thing name={thing} />
      </span>
      <span className="shelf-label">{label}</span>
      {(note !== '' || isLit) && (
        <span className="shelf-note">
          {isLit && <LitWindow />}
          {isLit && <span className="unseen">{t`Needs you`}</span>}
          {note}
        </span>
      )}
    </>
  );
}

interface PageOnShelfProps extends Pick<StandingProps, 'note' | 'isLit'> {
  page: DrawnPage;
  /** When it should show one group of rentals. */
  clusterId?: string;
  onOpen?: () => void;
}

export function PageOnShelf({ page, clusterId, onOpen, ...words }: PageOnShelfProps) {
  const inCluster = clusterId ? `?${new URLSearchParams({ cluster: clusterId })}` : '';
  return (
    <li>
      <Link to={`${page}${inCluster}`} className="on-shelf" onClick={onOpen}>
        <Standing {...DRAWN_PAGES[page]} {...words} />
      </Link>
    </li>
  );
}
