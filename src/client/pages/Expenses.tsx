import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { CATEGORY_IDS, DEDUCTIBLE } from '../../shared/categories.ts';
import { listOf, localDate } from '../../shared/format.ts';
import { dollars } from '../../shared/money.ts';
import type { Cluster } from '../../shared/records.ts';
import { plural, t } from '../../shared/translate.ts';
import { useAccount, useRole, useWritableClusters } from '../account.tsx';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { type Draft, emptyDraft, isStarted, SHARED } from '../draft.ts';
import { NO_NAME } from '../links.ts';
import { usePropertyNames } from '../properties.ts';
import { tx } from '../rich.tsx';
import { TableOfReceipts } from '../street/scenes.tsx';
import { keepAndSend } from '../take-receipts.ts';
import { AddReceipt } from '../ui/AddReceipt.tsx';
import { lineLabel } from '../ui/ExpenseInputs.tsx';
import { type Added, ExpenseTable, NewExpenseRow } from '../ui/ExpenseTable.tsx';
import { Problem } from '../ui/Field.tsx';
import { Page } from '../ui/Shell.tsx';
import { useWaitingReceipts } from '../ui/WaitingReceipts.tsx';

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
      <Page title={t`Expenses`}>
        <p>{t`Nothing is shared with you yet.`}</p>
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
  const wanted = params.get('expense');
  const isBelow = wanted !== null && data !== undefined && !data.expenses.some(({ id }) => id === wanted);
  // Somebody came for one that is further down than the list goes.
  const { data: further } = useRead(
    'list_expenses',
    isBelow ? { clusterId: cluster.id, expenseId: wanted } : null,
  );
  const { data: everything } = useRead(
    'list_expenses',
    canWrite ? { clusterId: cluster.id, limit: MOST_ROWS } : null,
  );
  const { id: userId } = useAccount().user;
  const [receipts, setReceipts] = useState<File[]>([]);
  const [typed, setTyped] = useState<{ draft: Draft; property: string } | null>(null);
  const [isReceiptLeft, setReceiptLeft] = useState(false);
  const latestReceipts = useRef(receipts);
  latestReceipts.current = receipts;
  const { state, search } = useLocation() as { state: { draft?: Draft } | null; search: string };
  const navigate = useNavigate();
  /** Came from the box while another one was half typed. They get their turn after that one. */
  const [waiting, setWaiting] = useState<Draft[]>([]);
  const [upNext] = waiting;
  const brought = state?.draft;
  const latestTyped = useRef(typed);
  latestTyped.current = typed;
  useEffect(() => {
    if (!brought) return;
    const isInTheMiddle =
      latestReceipts.current.length > 0 ||
      (latestTyped.current !== null && isStarted(latestTyped.current.draft));
    if (isInTheMiddle) setWaiting((all) => [...all, brought]);
    else setTyped({ draft: brought, property: '' });
    setTyping(true);
    // Otherwise it would be there again after somebody added it and came back.
    navigate({ search }, { replace: true, state: null });
  }, [brought, navigate, search]);
  const send = useAction((files: File[], expenseId: string) =>
    keepAndSend({ userId, clusterId: cluster.id }, files, expenseId),
  );
  const stuck = useWaitingReceipts(userId).filter(({ expenseId }) => expenseId !== undefined);
  const noteAdded = (added: Added) => {
    // Some may have been picked while the expense was still on its way.
    const { current: picked } = latestReceipts;
    if (picked.length > 0) void send.run(picked, added.id);
    setReceipts([]);
    setReceiptLeft(false);
    setLastAdded(added);
    if (upNext) setTyped({ draft: upNext, property: '' });
    setWaiting(([, ...others]) => others);
  };
  const undo = useAction(async ({ id: expenseId }: Added) => {
    const { receiptsKept } = await op<{ receiptsKept: number }>('delete_expense', {
      expenseId,
      keepsReceipts: true,
    });
    setLastAdded(null);
    setReceiptLeft(receiptsKept > 0);
  });

  const filterBy = (filters: Record<string, string>) =>
    setParams(
      (now) => {
        const next = new URLSearchParams(now);
        next.delete('add');
        next.delete('expense');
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
    ...(vendor ? [t`paid to ${vendor}`] : []),
    ...(isMissingReceipt ? [t`without a receipt`] : []),
    ...(nameId === NO_NAME ? [t`without a name of yours`] : []),
  ];
  const years = [...new Set([Number(year) || thisYear, ...previousYears(thisYear)])].sort((a, b) => b - a);
  const onlyProperty = properties?.length === 1 ? properties[0]?.id : undefined;
  // What somebody typed stays, with its receipts, whichever property the list shows.
  const isTheirs = typed !== null && (typed.property === property || isStarted(typed.draft));
  const draft = isTheirs ? typed.draft : emptyDraft(today, property || onlyProperty || '');
  const belongsToTyped = isStarted(draft) || receipts.length > 0;

  return (
    <Page title={t`Expenses`} scene={<TableOfReceipts />}>
      <div className="toolbar">
        {clusters.length > 1 && (
          <select
            aria-label={t`Cluster`}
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
          aria-label={t`Year`}
          className="input"
          value={year}
          onChange={(event) => filterBy({ year: event.target.value })}
        >
          {years.map((one) => (
            <option key={one}>{one}</option>
          ))}
          <option value={ALL_YEARS}>{t`All years`}</option>
        </select>
        <select
          aria-label={t`Property`}
          className="input"
          value={property}
          onChange={(event) => filterBy({ property: event.target.value })}
        >
          <option value="">{t`All properties`}</option>
          {properties?.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
          <option value={SHARED}>{t`Shared by all`}</option>
        </select>
        <select
          aria-label={t`What for`}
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
          <option value="">{t`Everything`}</option>
          {names && names.length > 0 && (
            <optgroup label={t`In your words`}>
              {names.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </optgroup>
          )}
          <optgroup label={t`On the tax form`}>
            <option value={`${ON_LINE}${DEDUCTIBLE}`}>{t`All that’s deducted this year`}</option>
            {CATEGORY_IDS.map((id) => (
              <option key={id} value={`${ON_LINE}${id}`}>
                {lineLabel(id)}
              </option>
            ))}
          </optgroup>
        </select>
        {isFiltered && (
          <Link
            className="text-button"
            replace
            to={clusters.length > 1 ? `?cluster=${cluster.id}` : '?'}
          >{t`Clear`}</Link>
        )}
        {data && (
          <p className="total">
            {plural(data.count, 'expense')} <strong>{dollars(data.total)}</strong>
          </p>
        )}
      </div>
      <div className="status" role="status">
        {upNext && (
          <span>{tx`${upNext.vendor || upNext.name || upNext.description || t`The new one`} is next. Add this one first.`}</span>
        )}
        {!lastAdded && isReceiptLeft && (
          <span>{tx`Taken out. Its receipt is in ${<Link to="/mailbox">{t`your mailbox`}</Link>}.`}</span>
        )}
        {!lastAdded && !isReceiptLeft && alsoOnly.length > 0 && (
          <span className="soft">{tx`Only those ${listOf(alsoOnly)}.`}</span>
        )}
        {lastAdded && (
          <>
            {tx`Added ${dollars(lastAdded.amount)}${lastAdded.vendor && t` to ${lastAdded.vendor}`}. ${year !== ALL_YEARS && !lastAdded.spentOn.startsWith(year) && <>{tx`It’s in ${lastAdded.spentOn.slice(0, 4)}, so it isn’t on this list.`} </>}`}
            <button
              type="button"
              className="text-button"
              disabled={undo.isBusy || send.isBusy}
              onClick={() => undo.run(lastAdded)}
            >{t`Undo`}</button>
          </>
        )}
        <div className="elsewhere">
          {canWrite && (
            <AddReceipt
              className="text-button"
              canDrop
              instead={
                belongsToTyped
                  ? {
                      where: t`the expense you’re typing in`,
                      take: (files) => setReceipts((all) => [...all, ...files]),
                    }
                  : undefined
              }
            />
          )}
          <Link className="text-button" to={`/expenses/names?cluster=${cluster.id}`}>{t`Your names`}</Link>
          <Link className="text-button" to={`/tax-time?cluster=${cluster.id}`}>{t`Tax time`}</Link>
        </div>
      </div>
      {stuck.length > 0 && !send.isBusy && (
        <p className="hint">
          {tx`${plural(stuck.length, 'receipt')} still on this device. See why in ${<Link to="/mailbox">{t`your mailbox`}</Link>}.`}
        </p>
      )}
      <Problem error={send.error ?? undo.error ?? error} />
      {error && !data && (
        <button type="button" className="button quiet" onClick={reload}>{t`Try again`}</button>
      )}
      {canWrite && !isTyping && (
        <button
          type="button"
          className="button quiet type-one-in"
          onClick={() => setTyping(true)}
        >{t`Type one in`}</button>
      )}
      {data && properties && (
        <ExpenseTable
          expenses={isBelow ? [...(further?.expenses ?? []), ...data.expenses] : data.expenses}
          properties={properties}
          past={everything?.expenses ?? []}
          today={today}
          canWrite={canWrite}
          wanted={wanted}
          entry={
            canWrite && (
              <NewExpenseRow
                clusterId={cluster.id}
                draft={draft}
                onChange={(next) => setTyped({ draft: next, property })}
                properties={properties}
                past={everything?.expenses ?? []}
                hasFocus={params.has('add')}
                isOpen={isTyping}
                receipts={{ receipts, onChange: setReceipts, isSending: send.isBusy }}
                onAdd={noteAdded}
              />
            )
          }
        />
      )}
      {data?.count === 0 && (
        <p className="nothing">
          {isFiltered ? t`Nothing matches.` : t`Nothing spent in ${year} yet. Lucky you.`}
        </p>
      )}
      {data && data.count > data.expenses.length && (
        <p className="nothing">
          {limit < MOST_ROWS ? (
            <button
              type="button"
              className="button quiet"
              onClick={() => setLimit(Math.min(limit + PAGE_SIZE, MOST_ROWS))}
            >{t`Show more`}</button>
          ) : (
            t`Showing the newest ${MOST_ROWS}. Choose a year or a property to see the rest.`
          )}
        </p>
      )}
    </Page>
  );
}

function previousYears(from: number): number[] {
  return Array.from({ length: YEARS_BACK }, (_, i) => from - i);
}
