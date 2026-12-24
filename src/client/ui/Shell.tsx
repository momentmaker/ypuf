import { type ReactNode, useEffect } from 'react';
import { Link, NavLink } from 'react-router';
import type { House } from '../../shared/house.ts';
import { useWritableClusters } from '../account.tsx';
import { Words } from '../street/Backdrop.tsx';
import { HouseOnLot } from '../street/Lot.tsx';
import { Sky, useSkyInk } from '../street/Sky.tsx';
import { useSky } from '../street/SkyProvider.tsx';
import { AddReceipt } from './AddReceipt.tsx';
import { Icon, type IconName } from './Icon.tsx';

const PLACES: { to: string; label: string; icon: IconName }[] = [
  { to: '/', label: 'Home', icon: 'home' },
  { to: '/properties', label: 'Properties', icon: 'properties' },
  { to: '/expenses', label: 'Expenses', icon: 'expenses' },
  { to: '/files', label: 'Files', icon: 'files' },
  { to: '/settings', label: 'Settings', icon: 'settings' },
];

export function TopBar({ name }: { name: string }) {
  const ink = useSkyInk<HTMLElement>();
  const canWrite = useWritableClusters().length > 0;
  return (
    <header className="top-bar" ref={ink}>
      <Link to="/" className="name">
        {name}
      </Link>
      <nav className="places" aria-label="Main">
        {PLACES.map(({ to, label }) => (
          <NavLink key={to} to={to} end={to === '/'}>
            {label}
          </NavLink>
        ))}
      </nav>
      {canWrite && (
        <>
          <Link to="/expenses?add" className="button for-computers">
            Add expense
          </Link>
          <AddReceipt className="button for-phones" />
        </>
      )}
    </header>
  );
}

export function Tabs() {
  return (
    <nav className="tabs" aria-label="Main">
      {PLACES.map(({ to, label, icon }) => (
        <NavLink key={to} to={to} end={to === '/'}>
          <Icon name={icon} />
          {label}
        </NavLink>
      ))}
    </nav>
  );
}

interface PageProps {
  title: string;
  subtitle?: ReactNode;
  back?: { to: string; label: string };
  /** The property this page is about. Its house stands on the horizon. */
  house?: House;
  isAwake?: boolean;
  children: ReactNode;
}

export function Page({ title, subtitle, back, house, isAwake = false, children }: PageProps) {
  const { season } = useSky();
  useDocumentTitle(title);
  return (
    <div className="page" data-sky>
      <TopBar name="ypuf" />
      <main>
        <div className={`strip ${house ? 'with-house' : ''}`}>
          <Sky isStrip />
          {house && (
            <div className={`strip-house ${isAwake ? '' : 'off'}`}>
              <HouseOnLot house={house} season={season} />
            </div>
          )}
          <div className="page-title">
            {back && (
              <Words>
                <Link to={back.to} className="back">
                  <Icon name="back" size={18} />
                  {back.label}
                </Link>
              </Words>
            )}
            <Words as="h1">{title}</Words>
            {subtitle && <Words>{subtitle}</Words>}
          </div>
        </div>
        <div className="work">{children}</div>
      </main>
      <Tabs />
    </div>
  );
}

export function useDocumentTitle(title: string): void {
  useEffect(() => {
    document.title = title === 'ypuf' ? title : `${title} · ypuf`;
  }, [title]);
}
