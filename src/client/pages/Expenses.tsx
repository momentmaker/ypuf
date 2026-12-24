import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { CATEGORY_IDS, DEDUCTIBLE } from '../../shared/categories.ts';
import { listOf, localDate, plural } from '../../shared/format.ts';
import { dollars } from '../../shared/money.ts';
import type { Cluster } from '../../shared/records.ts';
import { useAccount, useRole, useWritableClusters } from '../account.tsx';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { emptyDraft, SHARED } from '../draft.ts';
import { NO_NAME } from '../links.ts';
import { usePropertyNames } from '../properties.ts';
import { TableOfReceipts } from '../street/scenes.tsx';
import { lineLabel } from '../ui/ExpenseInputs.tsx';
import { type Added, ExpenseTable, NewExpenseRow } from '../ui/ExpenseTable.tsx';
import { Problem } from '../ui/Field.tsx';
import { Page } from '../ui/Shell.tsx';

const PAGE_SIZE = 100;
/** The most the server sends at once. Also how far back vendors are remembered. */
const MOST_ROWS = 500;
const YEARS_BACK = 8;
const ALL_YEARS = 'all';
/** Tells a tax line from one of the owner's names in the same list. */
const ON_LINE = 'line:';
const FILTERS = ['year', 'property', 'category', 'name', 'vendor', 'receipt'];

export function ExpensesPage() {
  const { clusters } = useAccount();
  const [firstWritable] = useWritableClusters();
  const [params] = useSearchParams();
  const usual = params.has('add') ? (firstWritable ?? clusters[0]) : clusters[0];
  const cluster = clusters.find(({ id }) => id === params.get('cluster')) ?? usual;
  if (!cluster) {
    return (
      <Page title="Expenses">
        <p>Nothing is shared with you yet.</p>
      </Page>
    );
  }
  return <Expenses key={cluster.id} cluster={cluster} clusters={clusters} />;
}

function Expenses({ cluster, clusters }: { cluster: Cluster; clusters: Cluster[] }) {
  const today = localDate(new Date());
  const thisYear = Number(today.slice(0, 4));
  const { canWrite } = useRole(cluster.id);
  const [params, setParams] = useSearchParams();
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [isTyping, setTyping] = useState(params.has('add'));
  const [lastAdded, setLastAdded] = useState<Added | null>(null);
  const properties = usePropertyNames(cluster.id);

  const year = params.get('year') ?? String(thisYear);
  const property = params.get('property') ?? '';
  const category = params.get('category') ?? '';
  const nameId = params.get('name') ?? '';
  const vendor = params.get('vendor') ?? '';
  const isMissingReceipt = params.get('receipt') === 'missing';
  const { data: names } = useRead('list_expense_names', { clusterId: cluster.id });
  const { data, error, reload } = useRead('list_expenses', {
    clusterId: cluster.id,
    limit,
    ...(year === ALL_YEARS ? {} : { year: Number(year) }),
    ...(property ? { propertyId: property === SHARED ? null : property } : {}),
    ...(category ? { category } : {}),
    ...(nameId ? { nameId: nameId === NO_NAME ? null : nameId } : {}),
    ...(vendor ? { vendor } : {}),
    ...(isMissingReceipt ? { hasReceipt: false } : {}),
  });
  const { data: everything } = useRead(
    'list_expenses',
    canWrite ? { clusterId: cluster.id, limit: MOST_ROWS } : null,
  );
  const undo = useAction(async (added: Added) => {
    await op('delete_expense', { expenseId: added.id });
    setLastAdded(null);
  });

  const filterBy = (filters: Record<string, string>) =>
    setParams(
      (now) => {
        const next = new URLSearchParams(now);
        next.delete('add');
        next.set('cluster', cluster.id);
        for (const [name, value] of Object.entries(filters)) {
          if (value) next.set(name, value);
          else next.delete(name);
        }
        return next;
      },
      { replace: true },
    );
  const isFiltered = FILTERS.some((name) => params.has(name));
  const alsoOnly = [
    ...(vendor ? [`paid to ${vendor}`] : []),
    ...(isMissingReceipt ? ['without a receipt'] : []),
    ...(nameId === NO_NAME ? ['without a name of yours'] : []),
  ];
  const years = [...new Set([Number(year) || thisYear, ...previousYears(thisYear)])].sort((a, b) => b - a);
  const onlyProperty = properties?.length === 1 ? properties[0]?.id : undefined;

  return (
    <Page title="Expenses" scene={<TableOfReceipts />}>
      <div className="toolbar">
        {clusters.length > 1 && (
          <select
            aria-label="Cluster"
            className="input"
            value={cluster.id}
            onChange={(event) => setParams({ cluster: event.target.value }, { replace: true })}
          >
            {clusters.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        )}
        <select
          aria-label="Year"
          className="input"
          value={year}
          onChange={(event) => filterBy({ year: event.target.value })}
        >
          {years.map((one) => (
            <option key={one}>{one}</option>
          ))}
          <option value={ALL_YEARS}>All years</option>
        </select>
        <select
          aria-label="Property"
          className="input"
          value={property}
          onChange={(event) => filterBy({ property: event.target.value })}
        >
          <option value="">All properties</option>
          {properties?.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
          <option value={SHARED}>Shared by all</option>
        </select>
        <select
          aria-label="What for"
          className="input what-for"
          value={category ? `${ON_LINE}${category}` : nameId === NO_NAME ? '' : nameId}
          onChange={({ target: { value } }) =>
            filterBy(
              value.startsWith(ON_LINE)
                ? { category: value.slice(ON_LINE.length), name: '' }
                : { category: '', name: value },
            )
          }
        >
          <option value="">Everything</option>
          {names && names.length > 0 && (
            <optgroup label="In your words">
              {names.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </optgroup>
          )}
          <optgroup label="On the tax form">
            <option value={`${ON_LINE}${DEDUCTIBLE}`}>All that’s deducted this year</option>
            {CATEGORY_IDS.map((id) => (
              <option key={id} value={`${ON_LINE}${id}`}>
                {lineLabel(id)}
              </option>
            ))}
          </optgroup>
        </select>
        {isFiltered && (
          <Link className="text-button" replace to={clusters.length > 1 ? `?cluster=${cluster.id}` : '?'}>
            Clear
          </Link>
        )}
        {data && (
          <p className="total">
            {plural(data.count, 'expense')} <strong>{dollars(data.total)}</strong>
          </p>
        )}
      </div>
      <p className="status" role="status">
        {!lastAdded && alsoOnly.length > 0 && <span className="soft">Only those {listOf(alsoOnly)}.</span>}
        {lastAdded && (
          <>
            Added {dollars(lastAdded.amount)}
            {lastAdded.vendor && ` to ${lastAdded.vendor}`}.{' '}
            {year !== ALL_YEARS && !lastAdded.spentOn.startsWith(year) && (
              <>It’s in {lastAdded.spentOn.slice(0, 4)}, so it isn’t on this list. </>
            )}
            <button
              type="button"
              className="text-button"
              disabled={undo.isBusy}
              onClick={() => undo.run(lastAdded)}
            >
              Undo
            </button>
          </>
        )}
        <span className="elsewhere">
          <Link className="text-button" to={`/expenses/names?cluster=${cluster.id}`}>
            Your names
          </Link>
          <Link className="text-button" to={`/tax-time?cluster=${cluster.id}`}>
            Tax time
          </Link>
        </span>
      </p>
      <Problem error={undo.error ?? error} />
      {error && !data && (
        <button type="button" className="button quiet" onClick={reload}>
          Try again
        </button>
      )}
      {canWrite && !isTyping && (
        <button type="button" className="button quiet type-one-in" onClick={() => setTyping(true)}>
          Type one in
        </button>
      )}
      {data && properties && (
        <ExpenseTable
          expenses={data.expenses}
          properties={properties}
          past={everything?.expenses ?? []}
          today={today}
          canWrite={canWrite}
          entry={
            canWrite && (
              <NewExpenseRow
                key={property}
                clusterId={cluster.id}
                start={emptyDraft(today, property || onlyProperty || '')}
                properties={properties}
                past={everything?.expenses ?? []}
                hasFocus={params.has('add')}
                isOpen={isTyping}
                onAdd={setLastAdded}
              />
            )
          }
        />
      )}
      {data?.count === 0 && (
        <p className="nothing">
          {isFiltered ? 'Nothing matches.' : `Nothing spent in ${year} yet. Lucky you.`}
        </p>
      )}
      {data && data.count > data.expenses.length && (
        <p className="nothing">
          {limit < MOST_ROWS ? (
            <button
              type="button"
              className="button quiet"
              onClick={() => setLimit(Math.min(limit + PAGE_SIZE, MOST_ROWS))}
            >
              Show more
            </button>
          ) : (
            `Showing the newest ${MOST_ROWS}. Choose a year or a property to see the rest.`
          )}
        </p>
      )}
    </Page>
  );
}

function previousYears(from: number): number[] {
  return Array.from({ length: YEARS_BACK }, (_, i) => from - i);
}
