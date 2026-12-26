import { Link, useSearchParams } from 'react-router';
import type { Earnings, PropertyEarnings, UsualCost } from '../../shared/earnings.ts';
import { listOf, localDate, wholeAmount } from '../../shared/format.ts';
import { dollars, fromCents, toCents } from '../../shared/money.ts';
import { isAsking } from '../../shared/questions.ts';
import type { Cluster } from '../../shared/records.ts';
import { plural, t } from '../../shared/translate.ts';
import { useRead } from '../data.ts';
import { SHARED } from '../draft.ts';
import { expensesPath } from '../links.ts';
import { houseOf, nameOf, useHomes } from '../properties.ts';
import { tx } from '../rich.tsx';
import { HouseOnLot } from '../street/Lot.tsx';
import { ClusterSelect, useChosenCluster } from '../ui/ClusterSelect.tsx';
import { Problem } from '../ui/Field.tsx';
import { Page } from '../ui/Shell.tsx';
import { YearSteps } from '../ui/YearSteps.tsx';
import './earnings.css';

const TITLE = t`What each one makes`;

export function EarningsPage() {
  const cluster = useChosenCluster();
  const [params] = useSearchParams();
  const year = Number(params.get('year')) || new Date().getFullYear();
  return (
    <Page title={TITLE}>
      {cluster ? (
        <Makes key={cluster.id} cluster={cluster} year={year} />
      ) : (
        <p>{t`Nothing is shared with you yet.`}</p>
      )}
    </Page>
  );
}

function Makes({ cluster, year }: { cluster: Cluster; year: number }) {
  const { id: clusterId } = cluster;
  const today = localDate(new Date());
  const { data, error, reload } = useRead('get_earnings', { clusterId, year, today });
  return (
    <>
      <div className="toolbar">
        <YearSteps year={year} />
        <ClusterSelect value={clusterId} />
      </div>
      <Problem error={error} />
      {error && !data && (
        <button type="button" className="button quiet" onClick={reload}>{t`Try again`}</button>
      )}
      {data && data.all === null && (
        <p className="nothing">
          {tx`No money in ${year} yet. Once there’s rent or an expense, this page says what’s left of it.`}
        </p>
      )}
      {data && data.all !== null && <Everything earnings={data} all={data.all} clusterId={clusterId} />}
    </>
  );
}

/** Without cents, because it's an average. */
const about = (amount: string) => wholeAmount(fromCents(Math.round(toCents(amount) / 100) * 100));
const isLoss = (amount: string) => toCents(amount) < 0;
const flip = (amount: string) => fromCents(-toCents(amount));

interface EverythingProps {
  earnings: Earnings;
  all: NonNullable<Earnings['all']>;
  clusterId: string;
}

function Everything({ earnings, all, clusterId }: EverythingProps) {
  const { year, properties, shared } = earnings;
  const { homes } = useHomes();
  const isSpentForAll = toCents(shared) !== 0;
  return (
    <>
      <p className="makes-says">
        {isLoss(all.perMonth)
          ? tx`In ${year}, your rentals cost you ${about(flip(all.perMonth))} a month more than they brought in.`
          : tx`In ${year}, your rentals kept ${about(all.perMonth)} a month, after everything.`}
      </p>
      <p className="soft makes-how">
        {tx`That’s the money that really came in and went out. Your ${<Link to={`/tax-time/${year}?cluster=${clusterId}`}>{t`taxable income`}</Link>} is a different number.`}
      </p>
      <ul className="rows makes-rows">
        {properties.map((one) => {
          const home = homes?.find(({ id }) => id === one.propertyId);
          return (
            <li key={one.propertyId} id={one.propertyId}>
              <span className={home && isAsking(home) ? 'makes-house' : 'makes-house off'}>
                {home && <HouseOnLot house={{ ...houseOf(home), trees: 'none' }} />}
              </span>
              <div className="makes-words">
                <h2>{home && <Link to={`/properties/${one.propertyId}`}>{nameOf(home)}</Link>}</h2>
                <p>{keptWords(one)}</p>
                <Notes one={one} />
              </div>
              <Statement one={one} clusterId={clusterId} year={year} />
            </li>
          );
        })}
      </ul>
      {isSpentForAll && (
        <p className="soft after">
          {tx`The total also counts ${<Link to={expensesPath({ cluster: clusterId, year, property: SHARED })}>{dollars(shared)}</Link>} that you spent for all of them.`}
        </p>
      )}
    </>
  );
}

function keptWords({ perMonth }: PropertyEarnings): string {
  return isLoss(perMonth)
    ? t`${about(flip(perMonth))} a month short`
    : t`${about(perMonth)} a month, after everything`;
}

const MISSING: Record<UsualCost, string> = { property_tax: t`property tax`, insurance: t`insurance` };

/** Fewer than this is what it takes to clean and paint. */
const FEWEST_EMPTY_DAYS = 14;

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
    missing.length > 0 && t`Not in here yet: ${listOf(missing.map((cost) => MISSING[cost]))}.`,
    months < 12 && t`Counted over ${plural(months, 'month')}.`,
  ].filter((note) => note !== false);
  return (
    <ul className="soft">
      {notes.map((note) => (
        <li key={note}>{note}</li>
      ))}
    </ul>
  );
}

function Statement({ one, clusterId, year }: { one: PropertyEarnings; clusterId: string; year: number }) {
  const spentHere = { cluster: clusterId, year, property: one.propertyId };
  const lines = [
    { label: t`Rent that came in`, amount: one.rent, to: '/rent' },
    { label: t`Everyday costs`, amount: flip(one.costs), to: expensesPath(spentHere) },
    { label: t`Loan payments`, amount: flip(one.loan), to: expensesPath(spentHere) },
    {
      label: t`Bought to last`,
      amount: flip(one.improvements),
      to: expensesPath({ ...spentHere, category: 'improvement' }),
    },
  ].filter(({ amount }) => toCents(amount) !== 0);
  return (
    <table className="sheet">
      <tbody>
        {lines.map(({ label, amount, to }) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            <td className="number">
              <Link to={to}>{dollars(amount)}</Link>
            </td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr className="sum">
          <th scope="row">{t`Left`}</th>
          <td className="number">{dollars(one.left)}</td>
        </tr>
      </tfoot>
    </table>
  );
}
