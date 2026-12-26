import { Link, useSearchParams } from 'react-router';
import type { HomeProperty } from '../../shared/home.ts';
import { dollars } from '../../shared/money.ts';
import { isAsking } from '../../shared/questions.ts';
import type { Cluster, PropertySummary } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { hasRoom, useAccount, useWritableClusters } from '../account.tsx';
import { useRead } from '../data.ts';
import { SHARED } from '../draft.ts';
import { expensesPath } from '../links.ts';
import { houseOf, nameOf, useHomes } from '../properties.ts';
import { tx } from '../rich.tsx';
import { addUp, type SpendingRow } from '../spending.ts';
import { HouseOnLot } from '../street/Lot.tsx';
import { Problem } from '../ui/Field.tsx';
import { Page } from '../ui/Shell.tsx';
import { SpendingHead } from '../ui/SpendingHead.tsx';
import { useWay, WaySwitch } from '../ui/WaySwitch.tsx';
import { YearSteps } from '../ui/YearSteps.tsx';

export function PropertiesPage() {
  const account = useAccount();
  const { clusters, contactEmail } = account;
  const canAdd = useWritableClusters().length > 0;
  const { homes, error, reload } = useHomes();
  const [params] = useSearchParams();
  const year = Number(params.get('year')) || new Date().getFullYear();
  return (
    <Page title={t`Properties`}>
      <div className="toolbar">
        <YearSteps year={year} />
        <WaySwitch />
        {canAdd &&
          (contactEmail && !hasRoom(account) ? (
            <a
              href={`mailto:${contactEmail}?subject=More%20properties`}
              className="button quiet last"
            >{t`Ask for room for more`}</a>
          ) : (
            <Link to="/properties/new" className="button quiet last">{t`Add a property`}</Link>
          ))}
      </div>
      <Problem error={error} />
      {error && !homes && (
        <button type="button" className="button quiet" onClick={reload}>{t`Try again`}</button>
      )}
      {homes?.length === 0 && <p className="nothing">{t`No rentals here yet.`}</p>}
      {homes &&
        clusters.map((cluster) => (
          <ClusterYear
            key={cluster.id}
            cluster={cluster}
            homes={homes.filter((home) => home.clusterId === cluster.id)}
            year={year}
            hasTitle={clusters.length > 1}
          />
        ))}
    </Page>
  );
}

interface Column {
  id: string;
  name: string;
  home: HomeProperty | null;
  summary: PropertySummary | undefined;
}

interface ClusterYearProps {
  cluster: Cluster;
  homes: HomeProperty[];
  year: number;
  hasTitle: boolean;
}

function ClusterYear({ cluster, homes, year, hasTitle }: ClusterYearProps) {
  const { data, error } = useRead('summarize_expenses', { clusterId: cluster.id, year });
  if (homes.length === 0) return null;
  const summaryOf = (id: string | null) => data?.properties.find(({ propertyId }) => propertyId === id);
  const shared = summaryOf(null);
  const columns: Column[] = homes
    .toSorted((a, b) => nameOf(a).localeCompare(nameOf(b), 'en', { numeric: true }))
    .map((home) => ({ id: home.id, name: nameOf(home), home, summary: summaryOf(home.id) }));
  if (shared) columns.push({ id: SHARED, name: t`Shared by all`, home: null, summary: shared });
  return (
    <section className="section">
      {hasTitle && <h2 className="cluster-name">{cluster.name}</h2>}
      <Problem error={error} />
      {data && (
        <>
          <YearSheet columns={columns} year={year} clusterId={cluster.id} />
          <Totals columns={columns} year={year} clusterId={cluster.id} />
        </>
      )}
    </section>
  );
}

/** Laid out like Schedule E: a column for each property, and a row for each line or each name. */
function YearSheet({ columns, year, clusterId }: { columns: Column[]; year: number; clusterId: string }) {
  const { isYours, add } = useWay();
  const { rows, totals } = add(columns.map(({ summary }) => summary));
  const hasTotal = columns.length > 1;

  const cells = ({ amounts, filter }: SpendingRow) => {
    const linkTo = (property: string | null) =>
      expensesPath({ cluster: clusterId, year, property, ...filter });
    return (
      <>
        {columns.map(({ id }, i) => (
          <Amount key={id} amount={amounts[i]} to={linkTo(id)} />
        ))}
        {hasTotal && <Amount amount={addUp(amounts)} to={linkTo(null)} />}
      </>
    );
  };

  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a wide table has to scroll by keyboard too
    <section className="scroller" tabIndex={0} aria-label={t`Spending in ${year}`}>
      <table className="sheet schedule-e">
        <thead>
          <tr className="houses">
            <td />
            {columns.map(({ id, home }) => (
              <td key={id} className={home && !isAsking(home) ? 'off' : ''}>
                {home && (
                  <Link to={`/properties/${id}`} tabIndex={-1} aria-hidden="true">
                    <HouseOnLot house={{ ...houseOf(home), trees: 'none' }} />
                  </Link>
                )}
              </td>
            ))}
            {hasTotal && <td />}
          </tr>
          <tr>
            <th scope="col">{isYours ? t`What for` : t`Schedule E line`}</th>
            {columns.map(({ id, name, home }) => (
              <th key={id} scope="col" className="number">
                {home ? <Link to={`/properties/${id}`}>{name}</Link> : name}
              </th>
            ))}
            {hasTotal && <th scope="col" className="number">{t`All together`}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <SpendingHead row={row} isYours={isYours} />
              {cells(row)}
            </tr>
          ))}
        </tbody>
        <tfoot>
          {totals.map((row, i) => (
            <tr key={row.key} className={i === 0 ? 'sum' : ''}>
              <th scope="row">{row.label}</th>
              {cells(row)}
            </tr>
          ))}
        </tfoot>
      </table>
    </section>
  );
}

function Amount({ amount, to }: { amount: string | null | undefined; to: string }) {
  return <td className="number">{amount ? <Link to={to}>{dollars(amount)}</Link> : null}</td>;
}

/** On a phone each property shows one number. The lines are a tap away. */
function Totals({ columns, year, clusterId }: { columns: Column[]; year: number; clusterId: string }) {
  return (
    <ul className="house-list">
      {columns.map(({ id, name, home, summary }) => {
        const spent = addUp(summary?.lines.map(({ total }) => total) ?? []);
        const words = (
          <span>
            <span className="name">{name}</span>
            <span className="soft">{tx`${dollars(spent)} spent in ${year}`}</span>
          </span>
        );
        return (
          <li key={id} className={home && !isAsking(home) ? 'off' : ''}>
            {home ? (
              <Link to={`/properties/${id}?year=${year}`}>
                <HouseOnLot house={{ ...houseOf(home), trees: 'none' }} />
                {words}
              </Link>
            ) : (
              <Link to={expensesPath({ cluster: clusterId, year, property: SHARED })}>{words}</Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
