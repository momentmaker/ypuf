import { type ReactNode, useEffect } from 'react';
import { Link, NavLink } from 'react-router';
import type { House } from '../../shared/house.ts';
import { t } from '../../shared/translate.ts';
import { useWritableClusters } from '../account.tsx';
import { HouseOnLot } from '../street/Lot.tsx';
import { Sky, useSkyInk } from '../street/Sky.tsx';
import { useSky } from '../street/SkyProvider.tsx';
import { SceneOnStrip } from '../street/scenes.tsx';
import { AddReceipt } from './AddReceipt.tsx';
import { Gliding } from './Gliding.tsx';
import { Icon } from './Icon.tsx';
import { JustDeletedNote } from './JustDeletedNote.tsx';
import { MORE, PLACES } from './places.ts';

const IN_BAR = [...PLACES.filter(({ shownIn }) => shownIn !== 'more'), MORE];
const IN_TABS = [...PLACES.filter(({ shownIn }) => shownIn === 'tabs'), MORE];

export function TopBar({ name }: { name: string }) {
  const canWrite = useWritableClusters().length > 0;
  return (
    <header className="top-bar on-sky">
      <Link to="/" className="name">
        {name}
      </Link>
      <nav className="places" aria-label={t`Main`}>
        {IN_BAR.map(({ to, label }) => (
          <NavLink key={to} to={to} end={to === '/'}>
            {label}
          </NavLink>
        ))}
      </nav>
      <Link to="/search" className="to-search" aria-label={t`Search`}>
        <Icon name="search" />
      </Link>
      {canWrite && (
        <>
          <Link to="/expenses?add" className="button for-computers">{t`Add expense`}</Link>
          <AddReceipt className="button for-phones" />
        </>
      )}
    </header>
  );
}

export function Tabs() {
  return (
    <nav className="tabs" aria-label={t`Main`}>
      {IN_TABS.map(({ to, label, icon }) => (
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
  back?: { to: string; label: string; state?: unknown };
  /** The property this page is about. Its house stands on the horizon. */
  house?: House;
  /** For the property's own page, where its house comes from the street. */
  homeId?: string;
  isAwake?: boolean;
  /** What stands on the horizon of a page that isn't about one property. */
  scene?: ReactNode;
  children: ReactNode;
}

export function Page({ title, subtitle, back, house, homeId, isAwake = false, scene, children }: PageProps) {
  const { season } = useSky();
  const ink = useSkyInk();
  useDocumentTitle(title);
  const drawing = house && <HouseOnLot house={house} season={season} />;
  return (
    <div className="page" style={ink} data-sky>
      <TopBar name="ypuf" />
      <main>
        <div className={`strip ${house ? 'with-house' : ''} ${scene ? 'with-scene' : ''}`}>
          <Sky isStrip />
          {house && (
            <div className={`strip-house ${isAwake ? '' : 'off'}`}>
              {homeId ? <Gliding homeId={homeId}>{drawing}</Gliding> : drawing}
            </div>
          )}
          {scene && <SceneOnStrip>{scene}</SceneOnStrip>}
          <div className="page-title on-sky">
            {back && (
              <p>
                <Link to={back.to} state={back.state} className="back">
                  <Icon name="back" size={18} />
                  {back.label}
                </Link>
              </p>
            )}
            <h1>{title}</h1>
            {subtitle && <p>{subtitle}</p>}
          </div>
        </div>
        <div className="work">{children}</div>
      </main>
      <JustDeletedNote />
      <Tabs />
    </div>
  );
}

export function useDocumentTitle(title: string): void {
  useEffect(() => {
    document.title = title === 'ypuf' ? title : `${title} · ypuf`;
  }, [title]);
}
