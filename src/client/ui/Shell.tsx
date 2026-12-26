import { type ReactNode, useEffect } from 'react';
import { Link, useLocation } from 'react-router';
import type { House } from '../../shared/house.ts';
import { t } from '../../shared/translate.ts';
import { useWritableClusters } from '../account.tsx';
import { HouseOnLot } from '../street/Lot.tsx';
import { Sky, useSkyInk } from '../street/Sky.tsx';
import { useSky } from '../street/SkyProvider.tsx';
import { AddReceipt } from './AddReceipt.tsx';
import { Gliding } from './Gliding.tsx';
import { Icon } from './Icon.tsx';
import { JustDeletedNote } from './JustDeletedNote.tsx';
import { backFrom, MENU, menuPlaceOf, type WayBack } from './places.ts';
import { wayBackFrom } from './ways-back.ts';

export function TopBar({ name }: { name: string }) {
  const here = menuPlaceOf(useLocation().pathname);
  const canWrite = useWritableClusters().length > 0;
  return (
    <header className="top-bar on-sky">
      <Link to="/" className="name">
        {name}
      </Link>
      <nav className="places" aria-label={t`Main`}>
        {MENU.map(({ to, label }) => (
          <Link key={to} to={to} aria-current={here === to ? 'page' : undefined}>
            {label}
          </Link>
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
  const here = menuPlaceOf(useLocation().pathname);
  return (
    <nav className="tabs" aria-label={t`Main`}>
      {MENU.map(({ to, label, icon }) => (
        <Link key={to} to={to} aria-current={here === to ? 'page' : undefined}>
          <Icon name={icon} />
          {label}
        </Link>
      ))}
    </nav>
  );
}

interface PageProps {
  title: string;
  subtitle?: ReactNode;
  /** For somebody who came here in no special way. A link can say another one in its state, see `backTo`. */
  back?: WayBack;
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
  const { pathname, search, state } = useLocation();
  const way =
    wayBackFrom(pathname, state) ?? back ?? backFrom(pathname, new URLSearchParams(search).get('cluster'));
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
              {homeId ? <Gliding id={homeId}>{drawing}</Gliding> : drawing}
            </div>
          )}
          {scene}
          <div className="page-title on-sky">
            {way && (
              <p>
                <Link to={way.to} state={{ ...way.state, isReturn: true }} className="back">
                  <Icon name="back" size={18} />
                  {way.label}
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
