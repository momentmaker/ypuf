import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { CATEGORIES, CATEGORY_IDS, DEDUCTIBLE, LOANS } from '../../shared/categories.ts';
import { dayName, listOf, localDate } from '../../shared/format.ts';
import type { HomeProperty } from '../../shared/home.ts';
import { dollars, toCents } from '../../shared/money.ts';
import type { Cluster, Expense } from '../../shared/records.ts';
import { plural, t } from '../../shared/translate.ts';
import { useAccount, useRole, useWritableClusters } from '../account.tsx';
import { roundly } from '../answers.ts';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { type Draft, emptyDraft, isStarted, SHARED } from '../draft.ts';
import { spentHeading } from '../headings.ts';
import { expensesPath, NO_NAME } from '../links.ts';
import { costThing } from '../pictures.ts';
import { nameOf, onlyId, useHomes, usePropertyNames } from '../properties.ts';
import { tx } from '../rich.tsx';
import { keepAndSend } from '../take-receipts.ts';
import { AddReceipt } from '../ui/AddReceipt.tsx';
import { Amount, DrawnRow, DrawnRows } from '../ui/DrawnRow.tsx';
import { lineLabel } from '../ui/ExpenseInputs.tsx';
import { type Added, ExpenseTable, NewExpenseRow } from '../ui/ExpenseTable.tsx';
import { Problem } from '../ui/Field.tsx';
import { HouseMinis } from '../ui/HouseMini.tsx';
import { NotLoaded } from '../ui/NotLoaded.tsx';
import { Shelf, Standing } from '../ui/Shelf.tsx';
import '../ui/shelf.css';
import { Page } from '../ui/Shell.tsx';
import { Thing } from '../ui/Thing.tsx';
import { useWaitingReceipts } from '../ui/WaitingReceipts.tsx';
import { type Went as Going, paidOnce, wentOut, whereItWent } from '../went.ts';
import './expenses.css';

const PAGE_SIZE = 100;
/** The most the server sends at once. Also how far back vendors are remembered. */
const MOST_ROWS = 500;
const YEARS_BACK = 8;
/** How many of the newest stand below the pictures. */
const LATEST = 6;
const ALL_YEARS = 'all';
/** Tells a tax line from one of the owner's names in the same list. */
const ON_LINE = 'line:';
/** Only the table can show these. The pictures are about a year, of all homes or of one. */
const IN_TABLE = ['category', 'name', 'vendor', 'receipt', 'expense', 'add', 'view'];
const FILTERS = ['category', 'name', 'vendor', 'receipt'];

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
        if (isTable) next.set('view', 'table');
        return next;
      },
      { replace: true },
    );
  const isFiltered = FILTERS.some((name) => params.has(name));
  const isTable = isTyping || year === ALL_YEARS || IN_TABLE.some((name) => params.has(name));
  const here = new URLSearchParams({ cluster: cluster.id, year, ...(property ? { property } : {}) });
  // The pictures need one year.
  const pictures = new URLSearchParams(here);
  if (year === ALL_YEARS) pictures.set('year', String(thisYear));
  const summary = useRead(
    'summarize_expenses',
    isTable ? null : { clusterId: cluster.id, year: Number(year) },
  );
  const about = property === '' ? undefined : property === SHARED ? null : property;
  const home = properties?.find(({ id }) => id === property)?.name ?? null;
  // The table has its own total, which follows what somebody filters.
  const canSay = about === undefined || home !== null;
  const heading =
    summary.data && canSay ? spentHeading(wentOut(summary.data, about), Number(year), home) : undefined;
  const table = `?${here}&view=table`;
  const alsoOnly = [
    ...(vendor ? [t`paid to ${vendor}`] : []),
    ...(isMissingReceipt ? [t`without a receipt`] : []),
    ...(nameId === NO_NAME ? [t`without a name of yours`] : []),
  ];
  const years = [...new Set([Number(year) || thisYear, ...previousYears(thisYear)])].sort((a, b) => b - a);
  // What somebody typed stays, with its receipts, whichever property the list shows.
  const isTheirs = typed !== null && (typed.property === property || isStarted(typed.draft));
  const draft = isTheirs ? typed.draft : emptyDraft(today, property || onlyId(properties ?? []));
  const belongsToTyped = isStarted(draft) || receipts.length > 0;

  return (
    <Page title={t`Expenses`} heading={heading}>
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
        {isTable && (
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
              <option value={`${ON_LINE}${LOANS}`}>{t`Whole loan payments`}</option>
              {CATEGORY_IDS.map((id) => (
                <option key={id} value={`${ON_LINE}${id}`}>
                  {lineLabel(id)}
                </option>
              ))}
            </optgroup>
          </select>
        )}
        {isFiltered && <Link className="text-button" replace to={table}>{t`Clear`}</Link>}
        {data && isTable && (
          <p className="total">
            {plural(data.count, 'expense')} <strong>{dollars(data.total)}</strong>
          </p>
        )}
        <nav className={isTable ? 'ways-switch' : 'ways-switch last'} aria-label={t`How to show it`}>
          <Link
            to={`?${pictures}`}
            replace
            aria-current={!isTable}
            onClick={() => setTyping(false)}
          >{t`Pictures`}</Link>
          <Link to={table} replace aria-current={isTable}>{t`Table`}</Link>
        </nav>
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
        {isTable && (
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
        )}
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
      {!isTable && <NotLoaded reads={[summary]} />}
      {!isTable && data && summary.data && (
        <Went
          went={whereItWent(summary.data, about)}
          onceOnly={paidOnce(summary.data, about)}
          here={{ cluster: cluster.id, year: Number(year), ...(property && { property }) }}
          latest={data.expenses.slice(0, LATEST)}
          today={today}
        />
      )}
      {!isTable && (
        <div className="after went-actions">
          {canWrite && <AddReceipt className="button quiet" canDrop />}
          {canWrite && (
            <button
              type="button"
              className="button quiet"
              onClick={() => setTyping(true)}
            >{t`Type one in`}</button>
          )}
        </div>
      )}
      {canWrite && isTable && !isTyping && (
        <button
          type="button"
          className="button quiet type-one-in"
          onClick={() => setTyping(true)}
        >{t`Type one in`}</button>
      )}
      {isTable && data && properties && (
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
      {isTable && data?.count === 0 && (
        <p className="nothing">
          {isFiltered ? t`Nothing matches.` : t`Nothing spent in ${year} yet. Lucky you.`}
        </p>
      )}
      {isTable && data && data.count > data.expenses.length && (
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

interface WentProps {
  went: Going[];
  /** What a lender paid out of the loan payments, so that it isn't in here twice. */
  onceOnly: string;
  here: Parameters<typeof expensesPath>[0];
  latest: Expense[];
  today: string;
}

/** Where the money of a year went, as things. Each one leads to its rows in the table. */
function Went({ went, onceOnly, here, latest, today }: WentProps) {
  const { homes } = useHomes();
  return (
    <>
      {went.length > 0 && (
        <section className="went">
          <h2>{t`Where it went`}</h2>
          <Shelf>
            {went.map(({ category, label, thing, amount }) => (
              <li key={category ?? 'rest'}>
                <Link
                  to={category ? expensesPath({ ...here, category }) : `${expensesPath(here)}&view=table`}
                  className="on-shelf"
                >
                  <Standing
                    thing={thing}
                    label={label}
                    note={toCents(amount) < 0 ? t`${roundly(amount)} back` : roundly(amount)}
                  />
                </Link>
              </li>
            ))}
          </Shelf>
          {toCents(onceOnly) > 0 && (
            <p className="soft after">
              {t`Your lender paid ${dollars(onceOnly)} of tax and insurance out of the loan payments, so it isn’t counted again here.`}
            </p>
          )}
        </section>
      )}
      {latest.length > 0 && (
        <section className="section">
          <h2>{t`Lately`}</h2>
          <DrawnRows>
            {latest.map((expense) => (
              <LatestRow
                key={expense.id}
                expense={expense}
                homes={homes?.filter(({ id }) => id === expense.propertyId) ?? []}
                to={expensesPath({ ...here, expense: expense.id })}
                today={today}
              />
            ))}
          </DrawnRows>
        </section>
      )}
    </>
  );
}

interface LatestRowProps {
  expense: Expense;
  homes: HomeProperty[];
  to: string;
  today: string;
}

function LatestRow({ expense, homes, to, today }: LatestRowProps) {
  const { category, name, vendor, description, spentOn, amount } = expense;
  const what = description || name || CATEGORIES[category].label;
  const about = [vendor, homes.map(nameOf)[0] ?? t`Shared by all`, dayName(spentOn, today)];
  return (
    <DrawnRow
      picture={<Thing name={costThing(category, [name, description].filter(Boolean).join(' '))} />}
      name={<Link to={to}>{what}</Link>}
      about={about.filter(Boolean).join(t`, `)}
      middle={<HouseMinis homes={homes} />}
      beside="side"
      side={<Amount>{dollars(amount)}</Amount>}
    />
  );
}

function previousYears(from: number): number[] {
  return Array.from({ length: YEARS_BACK }, (_, i) => from - i);
}
