import { Link, useSearchParams } from 'react-router';
import { CATEGORIES, CATEGORY_IDS, type CategoryId } from '../../shared/categories.ts';
import type { HomeProperty } from '../../shared/home.ts';
import { dollars, fromCents, toCents } from '../../shared/money.ts';
import type { Cluster, PropertySummary } from '../../shared/records.ts';
import { useAccount, useWritableClusters } from '../account.tsx';
import { useRead } from '../data.ts';
import { SHARED } from '../draft.ts';

import { houseOf, nameOf, useHomes } from '../properties.ts';
import { HouseOnLot } from '../street/Lot.tsx';
import { Problem } from '../ui/Field.tsx';
import { Page } from '../ui/Shell.tsx';
import { YearSteps } from '../ui/YearSteps.tsx';

export function PropertiesPage() {
  const { clusters } = useAccount();
  const canAdd = useWritableClusters().length > 0;
  const { homes, error, reload } = useHomes();
  const [params] = useSearchParams();
  const year = Number(params.get('year')) || new Date().getFullYear();
  return (
    <Page title="Properties">
      <div className="toolbar">
        <YearSteps year={year} />
        {canAdd && (
          <Link to="/properties/new" className="button quiet last">
            Add a property
          </Link>
        )}
      </div>
      <Problem error={error} />
      {error && !homes && (
        <button type="button" className="button quiet" onClick={reload}>
          Try again
        </button>
      )}
      {homes?.length === 0 && <p className="nothing">No rentals here yet.</p>}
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
  if (shared) columns.push({ id: SHARED, name: 'Shared by all', home: null, summary: shared });
  return (
    <section className="section">
      {hasTitle && <h2 className="cluster-name">{cluster.name}</h2>}
      <Problem error={error} />
      {data && (
        <>
          <ScheduleE columns={columns} year={year} clusterId={cluster.id} />
          <Totals columns={columns} year={year} clusterId={cluster.id} />
        </>
      )}
    </section>
  );
}

const sum = (amounts: string[]) => fromCents(amounts.reduce((cents, amount) => cents + toCents(amount), 0));

/** Laid out like Schedule E: a column for each property, and a row for each line. */
function ScheduleE({ columns, year, clusterId }: { columns: Column[]; year: number; clusterId: string }) {
  const amountIn = ({ summary }: Column, category: CategoryId) =>
    summary?.lines.find((line) => line.category === category)?.total;
  const used = CATEGORY_IDS.filter((category) => columns.some((column) => amountIn(column, category)));
  const deductible = used.filter((category) => CATEGORIES[category].scheduleELine !== null);
  const hasTotal = columns.length > 1;
  const expensesFor = (column: string | null, category?: CategoryId) =>
    `/expenses?${new URLSearchParams({
      cluster: clusterId,
      year: String(year),
      ...(column ? { property: column } : {}),
      ...(category ? { category } : {}),
    })}`;

  const row = (category: CategoryId) => {
    const amounts = columns.map((column) => amountIn(column, category));
    return (
      <>
        {columns.map((column, i) => (
          <Amount key={column.id} amount={amounts[i]} to={expensesFor(column.id, category)} />
        ))}
        {hasTotal && (
          <Amount
            amount={sum(amounts.filter((amount) => amount !== undefined))}
            to={expensesFor(null, category)}
          />
        )}
      </>
    );
  };
  const totals = (amountOf: (summary: PropertySummary | undefined) => string) => {
    const amounts = columns.map(({ summary }) => amountOf(summary));
    return (
      <>
        {columns.map(({ id }, i) => (
          <td key={id} className="number">
            {dollars(amounts[i] ?? '0.00')}
          </td>
        ))}
        {hasTotal && <td className="number">{dollars(sum(amounts))}</td>}
      </>
    );
  };

  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a wide table has to scroll by keyboard too
    <section className="scroller" tabIndex={0} aria-label={`Spending in ${year}`}>
      <table className="sheet schedule-e">
        <thead>
          <tr className="houses">
            <td />
            {columns.map(({ id, home }) => (
              <td key={id} className={home?.needs.length === 0 ? 'off' : ''}>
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
            <th scope="col">Schedule E line</th>
            {columns.map(({ id, name, home }) => (
              <th key={id} scope="col" className="number">
                {home ? <Link to={`/properties/${id}`}>{name}</Link> : name}
              </th>
            ))}
            {hasTotal && (
              <th scope="col" className="number">
                All together
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {deductible.map((category) => (
            <tr key={category}>
              <th scope="row">
                <span className="line">{CATEGORIES[category].scheduleELine}</span>
                {CATEGORIES[category].label}
              </th>
              {row(category)}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="sum">
            <th scope="row">To deduct</th>
            {totals((summary) => summary?.deductibleTotal ?? '0.00')}
          </tr>
          {used.includes('improvement') && (
            <tr>
              <th scope="row">Improvements, depreciated over years</th>
              {row('improvement')}
            </tr>
          )}
        </tfoot>
      </table>
    </section>
  );
}

function Amount({ amount, to }: { amount: string | undefined; to: string }) {
  return <td className="number">{amount === undefined ? null : <Link to={to}>{dollars(amount)}</Link>}</td>;
}

/** On a phone each property shows one number. The lines are a tap away. */
function Totals({ columns, year, clusterId }: { columns: Column[]; year: number; clusterId: string }) {
  return (
    <ul className="house-list">
      {columns.map(({ id, name, home, summary }) => {
        const spent = sum([summary?.deductibleTotal ?? '0.00', summary?.improvementTotal ?? '0.00']);
        const words = (
          <span>
            <span className="name">{name}</span>
            <span className="soft">
              {dollars(spent)} spent in {year}
            </span>
          </span>
        );
        return (
          <li key={id} className={home?.needs.length === 0 ? 'off' : ''}>
            {home ? (
              <Link to={`/properties/${id}?year=${year}`}>
                <HouseOnLot house={{ ...houseOf(home), trees: 'none' }} />
                {words}
              </Link>
            ) : (
              <Link to={`/expenses?cluster=${clusterId}&year=${year}&property=${SHARED}`}>{words}</Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
