import { Link } from 'react-router';
import { localDate } from '../../shared/format.ts';
import type { Cluster } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { aheadHeading, monthsAhead, type Stop, stopsAhead } from '../ahead.ts';
import { useRead } from '../data.ts';
import { backTo } from '../links.ts';
import { nameOf, useHomes } from '../properties.ts';
import { ClusterSelect, useChosenCluster } from '../ui/ClusterSelect.tsx';
import { DayTile } from '../ui/DayTile.tsx';
import { NotLoaded } from '../ui/NotLoaded.tsx';
import { Page } from '../ui/Shell.tsx';
import { Thing } from '../ui/Thing.tsx';
import './ahead.css';

const TITLE = t`What’s ahead`;

export function AheadPage() {
  const cluster = useChosenCluster();
  if (cluster) return <AheadOf key={cluster.id} cluster={cluster} />;
  return (
    <Page title={TITLE}>
      <p>{t`Nothing is shared with you yet.`}</p>
    </Page>
  );
}

function AheadOf({ cluster }: { cluster: Cluster }) {
  const { id: clusterId } = cluster;
  const today = localDate(new Date());
  const reads = {
    bills: useRead('list_bills', { clusterId }),
    leases: useRead('list_leases', { clusterId, today, includePast: true }),
    repairs: useRead('list_repairs', { clusterId }),
    things: useRead('list_equipment', { clusterId }),
    taxes: useRead('list_tax_cases', { clusterId, today }),
    weather: useRead('get_weather'),
  };
  const { homes } = useHomes();
  const [bills, leases, repairs] = [reads.bills.data, reads.leases.data, reads.repairs.data];
  const things = reads.things.data;
  // The county and the weather can take a moment, and the road is worth a look without them.
  const isReady = bills && leases && repairs && things && homes;
  const stops = isReady
    ? stopsAhead(
        {
          clusterId,
          bills,
          leases,
          repairs,
          things,
          taxes: reads.taxes.data,
          weather: reads.weather.data ?? [],
          names: new Map(
            homes.filter((home) => home.clusterId === clusterId).map((home) => [home.id, nameOf(home)]),
          ),
        },
        today,
      )
    : null;
  return (
    <Page title={TITLE} heading={stops ? aheadHeading(stops, today) : undefined}>
      <ClusterSelect value={clusterId} />
      <NotLoaded reads={Object.values(reads)} />
      {stops && <RoadAhead stops={stops} today={today} clusterId={clusterId} />}
    </Page>
  );
}

interface RoadAheadProps {
  stops: Stop[];
  today: string;
  clusterId: string;
}

/** A road that winds down the page, with a sign for each month and a stop for each day that matters. */
function RoadAhead({ stops, today, clusterId }: RoadAheadProps) {
  const back = backTo(`/ahead?${new URLSearchParams({ cluster: clusterId })}`, TITLE);
  return (
    <div className="ahead">
      {monthsAhead(stops, today).map(({ title, stops: here }) => (
        <section key={title}>
          <h2>
            <span>{title}</span>
          </h2>
          <ol>
            {here.map(({ key, on, thing, name, about, to, isLate }) => (
              <li key={key} className={isLate ? 'is-late' : undefined}>
                <Bend />
                <div className="ahead-stop">
                  <Thing name={thing} />
                  <p>
                    <Link to={to} state={back} className="name">
                      {name}
                    </Link>
                    <span className="soft">{about}</span>
                  </p>
                  <DayTile day={on} today={today} />
                </div>
              </li>
            ))}
          </ol>
        </section>
      ))}
      <p className="ahead-end soft">{t`That’s a year from today.`}</p>
    </div>
  );
}

/** One piece of the road. Every second one is turned around in the styles, so they meet. */
const Bend = () => (
  <svg className="bend" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    <path d="M50 0C50 30 78 24 78 50S50 70 50 100" />
    <path className="bend-line" d="M50 0C50 30 78 24 78 50S50 70 50 100" />
  </svg>
);
