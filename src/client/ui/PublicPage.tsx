import type { ReactNode } from 'react';
import type { House } from '../../shared/house.ts';
import type { Outside } from '../../shared/outside.ts';
import { HouseOnLot } from '../street/Lot.tsx';
import { Sky, useSkyInk } from '../street/Sky.tsx';
import { useSky } from '../street/SkyProvider.tsx';
import { LanguageSwitch } from './LanguageSwitch.tsx';
import { useDocumentTitle } from './Shell.tsx';

interface PublicPageProps {
  title: string;
  subtitle?: ReactNode;
  /** The one they stand in front of. */
  house?: House;
  children: ReactNode;
}

const FOR_RENT: Outside[] = [{ kind: 'sign' }];

/** A page for people without an account, so nothing on it leads into the app. */
export function PublicPage({ title, subtitle, house, children }: PublicPageProps) {
  const { season } = useSky();
  const ink = useSkyInk();
  useDocumentTitle(title);
  return (
    <main className="page public" style={ink} data-sky>
      <div className={house ? 'strip with-house' : 'strip'}>
        <Sky isStrip />
        {house && (
          <div className="strip-house">
            <HouseOnLot house={house} season={season} outside={FOR_RENT} />
          </div>
        )}
        <div className="page-title on-sky">
          <h1>{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <LanguageSwitch />
      </div>
      <div className="work">{children}</div>
    </main>
  );
}
