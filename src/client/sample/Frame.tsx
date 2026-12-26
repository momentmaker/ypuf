import { type ReactNode, useEffect, useRef } from 'react';
import { Link, NavLink } from 'react-router';
import type { House } from '../../shared/house.ts';
import { HouseOnLot } from '../street/Lot.tsx';
import { Sky, useSkyInk } from '../street/Sky.tsx';
import { useSky } from '../street/SkyProvider.tsx';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { AddAnything } from './AddAnything.tsx';
import type { Fold, Line } from './data.ts';
import { useSample } from './state.tsx';

export const APP = '/sample/app';

const PLACES: { to: string; label: string; icon: IconName }[] = [
  { to: APP, label: 'Home', icon: 'home' },
  { to: `${APP}/rentals`, label: 'Rentals', icon: 'properties' },
  { to: `${APP}/money`, label: 'Money', icon: 'expenses' },
];

/** Three places, and one box that finds or adds anything. */
export function Bar({ name }: { name: string }) {
  const { setAdding } = useSample();
  return (
    <header className="top-bar on-sky calm-bar">
      <Link to={APP} className="name">
        {name}
      </Link>
      <nav className="places" aria-label="Main">
        {PLACES.map(({ to, label }) => (
          <NavLink key={to} to={to} end={to === APP}>
            {label}
          </NavLink>
        ))}
      </nav>
      <button type="button" className="calm-box" onClick={() => setAdding(true)}>
        <Icon name="plus" size={18} />
        Add or find anything
      </button>
    </header>
  );
}

export function PhoneTabs() {
  const { setAdding } = useSample();
  const tab = ({ to, label, icon }: (typeof PLACES)[number]) => (
    <NavLink key={to} to={to} end={to === APP}>
      <Icon name={icon} />
      {label}
    </NavLink>
  );
  return (
    <nav className="tabs calm-tabs" aria-label="Main">
      {PLACES.map(tab)}
      <button type="button" onClick={() => setAdding(true)}>
        <Icon name="plus" />
        Add or find
      </button>
    </nav>
  );
}

interface CalmPageProps {
  title: string;
  /** The answer, before anything else. */
  sentence: string;
  house?: House;
  isAwake?: boolean;
  back?: { to: string; label: string };
  children: ReactNode;
}

export function CalmPage({ title, sentence, house, isAwake = false, back, children }: CalmPageProps) {
  const { season } = useSky();
  const { note, setNote } = useSample();
  const ink = useSkyInk();
  return (
    <div className="page" style={ink} data-sky>
      <Bar name="ypuf" />
      <main>
        <div className={`strip ${house ? 'with-house' : ''}`}>
          <Sky isStrip />
          {house && (
            <div className={`strip-house ${isAwake ? '' : 'off'}`}>
              <HouseOnLot house={house} season={season} />
            </div>
          )}
          <div className="page-title on-sky">
            {back && (
              <p>
                <Link to={back.to} className="back">
                  <Icon name="back" size={18} />
                  {back.label}
                </Link>
              </p>
            )}
            <h1>{title}</h1>
          </div>
        </div>
        <div className="work calm-work">
          <p className="calm-sentence">{sentence}</p>
          {children}
        </div>
      </main>
      {note !== null && (
        <p className="calm-note" role="status">
          {note}
          <button type="button" className="text-button" onClick={() => setNote(null)}>
            Undo
          </button>
        </p>
      )}
      <PhoneTabs />
      <AddAnything />
    </div>
  );
}

export function Lines({ lines }: { lines: Line[] }) {
  return (
    <ul className="rows">
      {lines.map(({ what, about, amount }) => (
        <li className="row" key={what}>
          <span className="grow">
            <span className="name">{what}</span>
            {about && <span className="soft">{about}</span>}
          </span>
          {amount && <span className="amount">{amount}</span>}
        </li>
      ))}
    </ul>
  );
}

/** Each says its answer while it's closed, so most of the time nobody has to open it. */
export function Folds({ folds }: { folds: Fold[] }) {
  return (
    <div className="calm-folds">
      {folds.map(({ title, answer, rows }) => (
        <details key={title}>
          <summary>
            <span className="calm-fold-title">{title}</span>
            <span className="calm-fold-answer">{answer}</span>
            <Icon name="forward" size={18} />
          </summary>
          <Lines lines={rows} />
        </details>
      ))}
    </div>
  );
}

interface SheetProps {
  title: string;
  isOpen: boolean;
  onClose: () => void;
  children: ReactNode;
}

/** Over the page on a computer, and from the bottom on a phone. */
export function Sheet({ title, isOpen, onClose, children }: SheetProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (isOpen && !dialog.current?.open) {
      dialog.current?.showModal();
      // The browser would pick the button that closes it.
      dialog.current?.querySelector('input')?.focus();
    }
    if (!isOpen) dialog.current?.close();
  }, [isOpen]);
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes a dialog by itself.
    <dialog
      ref={dialog}
      className="calm-sheet"
      aria-label={title}
      onClose={onClose}
      onClick={(event) => event.target === dialog.current && onClose()}
    >
      <div className="calm-sheet-inside">
        <div className="calm-sheet-top">
          <h2>{title}</h2>
          <button type="button" className="calm-close" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        {isOpen && children}
      </div>
    </dialog>
  );
}
