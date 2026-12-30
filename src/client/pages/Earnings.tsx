import { Link, useSearchParams } from 'react-router';
import { LOANS } from '../../shared/categories.ts';
import type { Earnings, PropertyEarnings, UsualCost } from '../../shared/earnings.ts';
import { listOf, localDate, wholeAmount } from '../../shared/format.ts';
import type { HomeProperty } from '../../shared/home.ts';
import { dollars, fromCents, toCents } from '../../shared/money.ts';
import type { Cluster } from '../../shared/records.ts';
import { plural, t } from '../../shared/translate.ts';
import { roundly } from '../answers.ts';
import { useRead } from '../data.ts';
import { SHARED } from '../draft.ts';
import { keptHeading } from '../headings.ts';
import { type KeptPart, keptBar, longestBar } from '../kept.ts';
import { expensesPath } from '../links.ts';
import { nameOf, useHomes } from '../properties.ts';
import { tx } from '../rich.tsx';
import { ClusterSelect, useChosenCluster } from '../ui/ClusterSelect.tsx';
import { HouseMinis } from '../ui/HouseMini.tsx';
import { NotLoaded } from '../ui/NotLoaded.tsx';
import { Page } from '../ui/Shell.tsx';
import { YearSteps } from '../ui/YearSteps.tsx';
import './earnings.css';

export function EarningsPage() {
  const cluster = useChosenCluster();
  const [params] = useSearchParams();
  const year = Number(params.get('year')) || new Date().getFullYear();
  if (cluster) return <Kept key={cluster.id} cluster={cluster} year={year} />;
  return (
    <Page title={t`Kept`}>
      <p>{t`Nothing is shared with you yet.`}</p>
    </Page>
  );
}

function Kept({ cluster: { id: clusterId }, year }: { cluster: Cluster; year: number }) {
  const today = localDate(new Date());
  const read = useRead('get_earnings', { clusterId, year, today });
  const { data } = read;
  return (
    <Page title={t`Kept`} heading={data && keptHeading(data, Number(today.slice(0, 4)))}>
      <div className="toolbar">
        <YearSteps year={year} />
        <ClusterSelect value={clusterId} />
      </div>
      <NotLoaded reads={[read]} />
      {data?.all === null && (
        <p className="nothing">{t`Once there’s rent or an expense, this page says what’s left of it.`}</p>
      )}
      {data && data.all !== null && <Homes earnings={data} clusterId={clusterId} />}
    </Page>
  );
}

function Homes({ earnings, clusterId }: { earnings: Earnings; clusterId: string }) {
  const { year, properties, shared } = earnings;
  const { homes } = useHomes();
  const isSpentForAll = toCents(shared) !== 0;
  return (
    <>
      <ul className="kept-homes">
        {properties.map((one) => (
          <KeptRow
            key={one.propertyId}
            one={one}
            home={homes?.find(({ id }) => id === one.propertyId)}
            longest={longestBar(properties)}
            spentHere={{ cluster: clusterId, year, property: one.propertyId }}
          />
        ))}
      </ul>
      <p className="soft after">
        {isSpentForAll &&
          tx`The total also counts ${<Link to={expensesPath({ cluster: clusterId, year, property: SHARED })}>{dollars(shared)}</Link>} that you spent for all of them. `}
        {tx`This is money that came in and went out. Your ${<Link to={`/tax-time/${year}?cluster=${clusterId}`}>{t`taxable income`}</Link>} is a different number.`}
      </p>
    </>
  );
}

const PARTS: Record<KeptPart, string> = {
  costs: t`Everyday costs`,
  loan: t`Loan payments`,
  last: t`Bought to last`,
  kept: t`Kept`,
};

interface KeptRowProps {
  one: PropertyEarnings;
  home: HomeProperty | undefined;
  /** Every bar has the same scale. */
  longest: number;
  spentHere: Parameters<typeof expensesPath>[0];
}

function KeptRow({ one, home, longest, spentHere }: KeptRowProps) {
  const { parts, total, rentEndsAt } = keptBar(one);
  const pathOf = (kind: KeptPart): string => {
    if (kind === 'last') return expensesPath({ ...spentHere, category: 'improvement' });
    return expensesPath(kind === 'loan' ? { ...spentHere, category: LOANS } : spentHere);
  };
  const isLoss = toCents(one.perMonth) < 0;
  return (
    <li id={one.propertyId}>
      <span className="kept-house">{home && <HouseMinis homes={[home]} />}</span>
      <div className="kept-words">
        <h2>{home && <Link to={`/properties/${one.propertyId}`}>{nameOf(home)}</Link>}</h2>
        <div className="kept-bar" style={{ width: `${(100 * total) / longest}%` }} aria-hidden="true">
          {parts.map(({ kind, amount }) => (
            <i
              key={kind}
              className={kind}
              style={{ flexGrow: toCents(amount) }}
              title={`${PARTS[kind]}: ${wholeAmount(amount)}`}
            />
          ))}
          {rentEndsAt !== null && <b style={{ left: `${100 * rentEndsAt}%` }} />}
        </div>
        <ul className="kept-parts">
          <li>
            {rentEndsAt !== null && <i className="rent-ends" />}
            {tx`Rent ${<Link to="/rent">{roundly(one.rent)}</Link>}`}
          </li>
          {parts.map(({ kind, amount }) => (
            <li key={kind}>
              <i className={kind} />
              {PARTS[kind]}{' '}
              {kind === 'kept' ? <b>{roundly(amount)}</b> : <Link to={pathOf(kind)}>{roundly(amount)}</Link>}
            </li>
          ))}
        </ul>
        <Notes one={one} />
      </div>
      <p className={isLoss ? 'kept-much late' : 'kept-much'}>
        <strong>{isLoss ? `−${roundly(one.perMonth)}` : roundly(one.perMonth)}</strong>
        <span>{t`a month`}</span>
      </p>
    </li>
  );
}

/** Without cents, because it's an average. */
const about = (amount: string) => wholeAmount(fromCents(Math.round(toCents(amount) / 100) * 100));

const MISSING: Record<UsualCost, string> = { property_tax: t`property tax`, insurance: t`insurance` };

/** Fewer than this is what it takes to clean and paint. */
const FEWEST_EMPTY_DAYS = 14;

/** What the bar can't say. What isn't in it yet always shows, because then the amount is too good to be true. */
function Notes({ one }: { one: PropertyEarnings }) {
  const { perMonthWithoutImprovements: without, onlyImprovement, missing, months } = one;
  const { loanPaidDown, emptyDays, emptyRent } = one;
  const notes = [
    without !== null &&
      (onlyImprovement === null
        ? t`Without what you bought to last, it’s ${about(without)} a month.`
        : t`Without “${onlyImprovement}”, it’s ${about(without)} a month.`),
    toCents(loanPaidDown) > 0 && t`Your loan shrank by ${about(loanPaidDown)}. That’s yours, too.`,
    emptyDays >= FEWEST_EMPTY_DAYS &&
      t`It was empty for ${plural(emptyDays, 'day')}, which is about ${about(emptyRent)} in rent.`,
    months < 12 && t`Counted over ${plural(months, 'month')}.`,
  ].filter((note) => note !== false);
  return (
    <>
      {missing.length > 0 && (
        <p className="soft">{t`Not in here yet: ${listOf(missing.map((cost) => MISSING[cost]))}.`}</p>
      )}
      {notes.length > 0 && (
        <details className="more">
          <summary>{t`Good to know`}</summary>
          <ul className="soft">
            {notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
