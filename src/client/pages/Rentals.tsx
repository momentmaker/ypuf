import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router';
import { localDate } from '../../shared/format.ts';
import type { HomeProperty } from '../../shared/home.ts';
import { isAsking, litFirst, withoutOffers } from '../../shared/questions.ts';
import type { Cluster, Lease, Property } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { coldest, freezeNight } from '../../shared/weather.ts';
import { hasRoom, useAccount, useWritableClusters } from '../account.tsx';
import type { Renters } from '../answers.ts';
import type { Reads } from '../api.ts';
import { useRead } from '../data.ts';
import { litPages } from '../lit-pages.ts';
import { adsNote, marksOf, repairsNote, toSignNote } from '../notes.ts';
import { houseOf, nameOf, useHomes } from '../properties.ts';
import { HouseOnLot } from '../street/Lot.tsx';
import { useSky } from '../street/SkyProvider.tsx';
import { Gliding } from '../ui/Gliding.tsx';
import { Icon, LitWindow } from '../ui/Icon.tsx';
import { NotLoaded } from '../ui/NotLoaded.tsx';
import { PageOnShelf, Shelf } from '../ui/Shelf.tsx';
import { Page } from '../ui/Shell.tsx';
import './rentals.css';

/** With more rentals than this, only the first ones show, and every one that needs the owner. */
const MOST_AT_FIRST = 8;
const FIRST = 6;

export function RentalsPage() {
  const [params] = useSearchParams();
  const { homes: all, error } = useHomes();
  const homes = all?.map(withoutOffers);
  const { clusters } = useAccount();
  // This address had each rental's year before.
  if (params.has('year') || params.has('by')) return <Navigate to={`/spending?${params}`} replace />;
  const hasNone = homes?.length === 0;
  return (
    <Page title={t`Rentals`}>
      <NotLoaded reads={[{ error }]} />
      {hasNone && (
        <>
          <p className="nothing">{t`No rentals here yet.`}</p>
          <AddRental isFirst />
        </>
      )}
      {(homes || error) &&
        clusters.map((cluster) => (
          <ClusterRentals
            key={cluster.id}
            cluster={cluster}
            homes={homes?.filter((home) => home.clusterId === cluster.id)}
            hasTitle={clusters.length > 1}
          />
        ))}
      {!hasNone && <AddRental />}
    </Page>
  );
}

function AddRental({ isFirst = false }: { isFirst?: boolean }) {
  const account = useAccount();
  const canAdd = useWritableClusters().length > 0;
  if (!canAdd) return null;
  return (
    <p className="add-rental">
      {account.contactEmail && !hasRoom(account) ? (
        <a
          href={`mailto:${account.contactEmail}?subject=More%20properties`}
          className="button quiet"
        >{t`Ask for room for more`}</a>
      ) : (
        <Link to="/properties/new" className={isFirst ? 'button' : 'button quiet'}>
          {t`Add a property`}
        </Link>
      )}
    </p>
  );
}

interface ClusterRentalsProps {
  cluster: Cluster;
  /** Undefined when they didn't load. The rest of the page works without them. */
  homes: HomeProperty[] | undefined;
  hasTitle: boolean;
}

function ClusterRentals({ cluster, homes: loaded, hasTitle }: ClusterRentalsProps) {
  const homes = loaded ?? [];
  const { id: clusterId, name } = cluster;
  const today = localDate(new Date());
  const reads = {
    leases: useRead('list_leases', { clusterId, today }),
    properties: useRead('list_properties', { clusterId }),
    repairs: useRead('list_repairs', { clusterId }),
    listings: useRead('list_listings', { clusterId }),
    signings: useRead('list_signings', { clusterId }),
  };
  const [leases, properties] = [reads.leases.data, reads.properties.data];
  const rentersOf = (id: string) => leases && properties && rentersAt(id, properties, leases);
  return (
    <section className="section">
      {hasTitle && <h2 className="cluster-title">{name}</h2>}
      {loaded && <NotLoaded reads={Object.values(reads)} />}
      {homes.length > 0 && <Homes homes={homes} rentersOf={rentersOf} today={today} />}
      <Around
        clusterId={clusterId}
        isOnly={!hasTitle}
        homes={homes}
        repairs={reads.repairs.data}
        listings={reads.listings.data}
        signings={reads.signings.data}
      />
    </section>
  );
}

interface HomesProps {
  homes: HomeProperty[];
  rentersOf: (id: string) => Renters | undefined;
  today: string;
}

function Homes({ homes, rentersOf, today }: HomesProps) {
  const [isShowingAll, setShowingAll] = useState(false);
  const { state: cameFrom } = useLocation() as { state: { home?: string } | null };
  const all = litFirst(homes);
  const first = all.slice(0, Math.max(FIRST, all.filter(isAsking).length));
  const isFurtherDown = all.slice(first.length).some(({ id }) => id === cameFrom?.home);
  const isWhole = homes.length <= MOST_AT_FIRST || isShowingAll || isFurtherDown;
  const shown = isWhole ? all : first;
  return (
    <>
      <ul className="homes">
        {shown.map((home) => (
          <HomeRow
            key={home.id}
            home={home}
            renters={rentersOf(home.id)}
            today={today}
            wasHere={home.id === cameFrom?.home}
          />
        ))}
      </ul>
      {shown.length < all.length && (
        <button type="button" className="text-button all-homes" onClick={() => setShowingAll(true)}>
          {t`Show all ${all.length}`}
        </button>
      )}
    </>
  );
}

const rentersAt = (id: string, properties: Property[], leases: Lease[]): Renters => ({
  units: properties.find((one) => one.id === id)?.units ?? [],
  leases: leases.filter(({ propertyId }) => propertyId === id),
});

interface HomeRowProps {
  home: HomeProperty;
  renters: Renters | undefined;
  today: string;
  /** Somebody just came back from its page. */
  wasHere: boolean;
}

function HomeRow({ home, renters, today, wasHere }: HomeRowProps) {
  const { season } = useSky();
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => {
    // After the new page went to its top.
    if (wasHere) requestAnimationFrame(() => row.current?.scrollIntoView({ block: 'nearest' }));
  }, [wasHere]);
  return (
    <li ref={row} className={isAsking(home) ? '' : 'off'}>
      <Link to={`/properties/${home.id}`}>
        <span className="home-ground">
          <Gliding id={home.id}>
            <HouseOnLot house={{ ...houseOf(home), trees: 'none' }} season={season} />
          </Gliding>
        </span>
        <span>
          <span className="home-name">{nameOf(home)}</span>
          {home.kind !== 'land' && renters && (
            <span className="home-marks">
              {marksOf(renters, home.needs, today).map(({ words, look }) => (
                <span key={words}>
                  {look === 'lit' && <LitWindow />}
                  {look === 'good' && <Icon name="check" size={18} />}
                  {words}
                </span>
              ))}
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}

interface AroundProps {
  clusterId: string;
  /** No other group of rentals on the page has the same drawings. */
  isOnly: boolean;
  homes: HomeProperty[];
  repairs: Reads['list_repairs'] | undefined;
  listings: Reads['list_listings'] | undefined;
  signings: Reads['list_signings'] | undefined;
}

/** What isn't about one house. */
function Around({ clusterId, isOnly, homes, repairs, listings, signings }: AroundProps) {
  const { data: weather } = useRead('get_weather');
  const freeze = coldest(
    weather?.filter(({ propertyIds }) => homes.some(({ id }) => propertyIds.includes(id))) ?? [],
  );
  const lit = litPages(homes);
  return (
    <Shelf>
      <PageOnShelf
        page="/repairs"
        clusterId={clusterId}
        note={repairs ? repairsNote(repairs) : ''}
        isLit={lit.has('/repairs')}
        glides={isOnly}
      />
      <PageOnShelf
        page="/listings"
        note={listings ? adsNote(listings) : ''}
        isLit={lit.has('/listings')}
        glides={isOnly}
      />
      <PageOnShelf
        page="/papers"
        clusterId={clusterId}
        note={signings ? toSignNote(signings, new Date()) : ''}
        isLit={lit.has('/papers')}
        glides={isOnly}
      />
      <PageOnShelf page="/files" clusterId={clusterId} glides={isOnly} />
      {freeze && <PageOnShelf page="/freeze" note={freezeNight(freeze)} glides={isOnly} />}
    </Shelf>
  );
}
