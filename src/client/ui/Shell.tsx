import { type ReactNode, useEffect } from 'react';
import { Link, useLocation } from 'react-router';
import type { House } from '../../shared/house.ts';
import { t } from '../../shared/translate.ts';
import { useWritableClusters } from '../account.tsx';
import { useOpenBox } from '../box/open-box.ts';
import { HouseOnLot } from '../street/Lot.tsx';
import { Sky, useSkyInk } from '../street/Sky.tsx';
import { useSky } from '../street/SkyProvider.tsx';
import { Gliding } from './Gliding.tsx';
import { Icon } from './Icon.tsx';
import { JustDoneNote } from './JustDoneNote.tsx';
import { PhoneInvite } from './PhoneInvite.tsx';
import { backFrom, DRAWN_PAGES, drawnPageAt, MENU, menuPlaceOf, type WayBack } from './places.ts';
import { Thing } from './Thing.tsx';
import { wayBackFrom } from './ways-back.ts';

export function TopBar({ name }: { name: string }) {
  const here = menuPlaceOf(useLocation().pathname);
  const canWrite = useWritableClusters().length > 0;
  const openBox = useOpenBox();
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
      <button type="button" className="to-box" onClick={openBox}>
        <Icon name={canWrite ? 'plus' : 'search'} size={18} />
        {t`Everything`}
      </button>
    </header>
  );
}

export function Tabs() {
  const here = menuPlaceOf(useLocation().pathname);
  const canWrite = useWritableClusters().length > 0;
  const openBox = useOpenBox();
  return (
    <nav className="tabs" aria-label={t`Main`}>
      {MENU.map(({ to, label, icon }) => (
        <Link key={to} to={to} aria-current={here === to ? 'page' : undefined}>
          <Icon name={icon} />
          {label}
        </Link>
      ))}
      <button type="button" onClick={openBox}>
        <Icon name={canWrite ? 'plus' : 'search'} />
        {t`Everything`}
      </button>
    </nav>
  );
}

interface PageProps {
  title: string;
  /** What the page says at the top, instead of its name. */
  heading?: string | undefined;
  subtitle?: ReactNode;
  /** For somebody who came here in no special way. A link can say another one in its state, see `backTo`. */
  back?: WayBack;
  /** The property this page is about. Its house stands on the horizon. */
  house?: House;
  /** For the property's own page, where its house comes from the street. */
  homeId?: string;
  isAwake?: boolean;
  /** What stands on the horizon instead of the drawing that led here. */
  scene?: ReactNode;
  /** A row across the whole horizon, with its words on the ground. */
  stage?: ReactNode;
  /** Stands beside the stage, and below it on a phone. */
  beside?: ReactNode;
  children: ReactNode;
}

export function Page(props: PageProps) {
  const {
    title,
    heading,
    subtitle,
    back,
    house,
    homeId,
    isAwake = false,
    scene,
    stage,
    beside,
    children,
  } = props;
  const { season, light } = useSky();
  const ink = useSkyInk();
  const { pathname, search, state } = useLocation();
  const way =
    wayBackFrom(pathname, state) ?? back ?? backFrom(pathname, new URLSearchParams(search).get('cluster'));
  useDocumentTitle(title);
  const drawing = house && <HouseOnLot house={house} season={season} />;
  const drawn = house || scene || stage ? null : drawnPageAt(pathname);
  return (
    <div className="page" style={ink} data-sky>
      <TopBar name="ypuf" />
      <main className={beside ? 'with-beside' : undefined}>
        <div
          className={`strip ${house ? 'with-house' : ''} ${scene || drawn ? 'with-scene' : ''} ${stage ? 'with-stage' : ''}`}
        >
          <Sky isStrip />
          {stage && (
            <div
              className="strip-ground"
              style={{ background: `linear-gradient(${light.ground.join(', ')})` }}
            />
          )}
          {house && (
            <div className={`strip-house ${isAwake ? '' : 'off'}`}>
              {homeId ? <Gliding id={homeId}>{drawing}</Gliding> : drawing}
            </div>
          )}
          {scene}
          {drawn && (
            <div className="strip-thing">
              <Gliding id={drawn}>
                <Thing name={DRAWN_PAGES[drawn].thing} />
              </Gliding>
            </div>
          )}
          <div className="page-title on-sky">
            {way && (
              <p>
                <Link to={way.to} state={{ ...way.state, isReturn: true }} className="back">
                  <Icon name="back" size={18} />
                  {way.label}
                </Link>
              </p>
            )}
            <h1>{heading ?? title}</h1>
            {subtitle && <p>{subtitle}</p>}
          </div>
          {stage}
        </div>
        {beside}
        <div className="work">{children}</div>
      </main>
      <JustDoneNote />
      <PhoneInvite />
      <Tabs />
    </div>
  );
}

export function useDocumentTitle(title: string): void {
  useEffect(() => {
    document.title = title === 'ypuf' ? title : `${title} · ypuf`;
  }, [title]);
}
