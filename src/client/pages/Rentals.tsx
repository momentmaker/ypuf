import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router';
import { localDate } from '../../shared/format.ts';
import type { HomeProperty } from '../../shared/home.ts';
import { isAsking } from '../../shared/questions.ts';
import type { Cluster, Lease, Property } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { freezeNight } from '../../shared/weather.ts';
import { hasRoom, useAccount, useWritableClusters } from '../account.tsx';
import {
  adsAnswer,
  outToSignAnswer,
  type Renters,
  rentalSentence,
  rentalsSentence,
  repairsAnswer,
} from '../answers.ts';
import { useRead } from '../data.ts';
import { houseOf, nameOf, useHomes } from '../properties.ts';
import { HouseOnLot } from '../street/Lot.tsx';
import { useSky } from '../street/SkyProvider.tsx';
import { Problem } from '../ui/Field.tsx';
import { Gliding } from '../ui/Gliding.tsx';
import { Lead, Leads } from '../ui/Leads.tsx';
import { Page } from '../ui/Shell.tsx';
import '../ui/fold.css';

/** With more rentals than this, only the first ones show, and those are the ones that need the owner most. */
const MOST_AT_FIRST = 8;
const FIRST = 6;

export function RentalsPage() {
  const [params] = useSearchParams();
  const { homes, error, reload } = useHomes();
  const { clusters } = useAccount();
  const [mine] = clusters;
  // This address had each rental's year before.
  if (params.has('year')) return <Navigate to={`/spending?${params}`} replace />;
  return (
    <Page title={t`Rentals`}>
      <Problem error={error} />
      {error && !homes && (
        <button type="button" className="button quiet" onClick={reload}>{t`Try again`}</button>
      )}
      {homes &&
        clusters.map((cluster) => (
          <ClusterRentals
            key={cluster.id}
            cluster={cluster}
            homes={homes.filter((home) => home.clusterId === cluster.id)}
            hasTitle={clusters.length > 1}
          />
        ))}
      {homes?.length === 0 ? (
        <>
          <p className="nothing">{t`No rentals here yet.`}</p>
          <AddRental isFirst />
          {mine && <Around clusterId={mine.id} />}
        </>
      ) : (
        <AddRental />
      )}
    </Page>
  );
}

function AddRental({ isFirst = false }: { isFirst?: boolean }) {
  const account = useAccount();
  const canAdd = useWritableClusters().length > 0;
  if (!canAdd) return null;
  return (
    <p className="fold-also">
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
  homes: HomeProperty[];
  hasTitle: boolean;
}

function ClusterRentals({ cluster, homes, hasTitle }: ClusterRentalsProps) {
  const { id: clusterId, name } = cluster;
  const today = localDate(new Date());
  const { state: cameFrom } = useLocation() as { state: { home?: string } | null };
  const [isShowingAll, setShowingAll] = useState(
    () => homes.length <= MOST_AT_FIRST || homes.findIndex(({ id }) => id === cameFrom?.home) >= FIRST,
  );
  const shown = isShowingAll ? homes : homes.slice(0, FIRST);
  const { data: leases } = useRead('list_leases', { clusterId, today });
  const { data: properties } = useRead('list_properties', { clusterId });
  if (homes.length === 0) return null;
  const rentersOf = (id: string) => leases && properties && rentersAt(id, properties, leases);
  const livable = homes.filter(({ kind }) => kind !== 'land');
  const all = livable.flatMap(({ id }) => rentersOf(id) ?? []);
  return (
    <section className="section">
      {hasTitle && <h2 className="cluster-title">{name}</h2>}
      {all.length > 0 && <p className="sentence">{rentalsSentence(all, today)}</p>}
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
      {shown.length < homes.length && (
        <button type="button" className="text-button all-homes" onClick={() => setShowingAll(true)}>
          {t`Show all ${homes.length}`}
        </button>
      )}
      <Around clusterId={clusterId} />
    </section>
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
        <Gliding id={home.id}>
          <HouseOnLot house={{ ...houseOf(home), trees: 'none' }} season={season} />
        </Gliding>
        <span>
          <span className="home-name">{nameOf(home)}</span>
          <span className="soft">
            {home.kind === 'land' || !renters ? '' : rentalSentence(renters, today)}
          </span>
        </span>
      </Link>
    </li>
  );
}

/** What isn't about one house. */
function Around({ clusterId }: { clusterId: string }) {
  const { data: repairs } = useRead('list_repairs', { clusterId });
  const { data: listings } = useRead('list_listings', { clusterId });
  const { data: signings } = useRead('list_signings', { clusterId });
  const { data: weather } = useRead('get_weather');
  const [freeze] = weather?.flatMap((one) => one.freeze ?? []) ?? [];
  const inCluster = `?${new URLSearchParams({ cluster: clusterId })}`;
  return (
    <Leads>
      <Lead to={`/repairs${inCluster}`} title={t`Repairs`} answer={repairs ? repairsAnswer(repairs) : null} />
      <Lead to="/listings" title={t`For rent`} answer={listings ? adsAnswer(listings) : null} />
      <Lead
        to={`/papers${inCluster}`}
        title={t`Papers`}
        answer={signings ? outToSignAnswer(signings, new Date()) : null}
      />
      <Lead to="/files" title={t`Photos and files`} answer={t`Receipts, photos, and papers`} />
      {freeze && <Lead to="/freeze" title={t`Hard freeze`} answer={freezeNight(freeze)} />}
    </Leads>
  );
}
