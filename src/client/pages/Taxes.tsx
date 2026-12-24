import { Link } from 'react-router';
import { localDate } from '../../shared/format.ts';
import { wholeDollars } from '../../shared/packet.ts';
import type { Cluster } from '../../shared/records.ts';
import type { PropertyTaxes, TaxCaseSummary, TaxOverview } from '../../shared/taxes.ts';
import { useAccount } from '../account.tsx';
import { useRead } from '../data.ts';
import { houseOf, nameOf, useHomes } from '../properties.ts';
import { HouseOnLot } from '../street/Lot.tsx';
import { Courthouse } from '../street/scenes.tsx';
import {
  isWorthProtesting,
  nearestSeason,
  needsFiling,
  seasonWords,
  standingWords,
  valueTakenOff,
} from '../tax-words.ts';
import { Problem } from '../ui/Field.tsx';
import { Page } from '../ui/Shell.tsx';
import './taxes.css';
import { t } from '../../shared/translate.ts';
import { tx } from '../rich.tsx';

export function TaxesPage() {
  const { clusters } = useAccount();
  const { homes } = useHomes();
  const withHomes = clusters.filter(({ id }) => homes?.some(({ clusterId }) => clusterId === id));
  return (
    <Page
      title={t`Property taxes`}
      subtitle={t`What the county says, next to homes like yours`}
      scene={<Courthouse />}
    >
      {homes?.length === 0 && (
        <p className="nothing">{tx`Nothing to compare yet. ${<Link to="/properties/new">{t`Add a property`}</Link>} first.`}</p>
      )}
      {withHomes.map((cluster) => (
        <ClusterTaxes key={cluster.id} cluster={cluster} hasTitle={withHomes.length > 1} />
      ))}
    </Page>
  );
}

function ClusterTaxes({ cluster, hasTitle }: { cluster: Cluster; hasTitle: boolean }) {
  const today = localDate(new Date());
  const { data, error } = useRead('list_tax_cases', { clusterId: cluster.id, today });
  return (
    <section className="section">
      {hasTitle && <h2 className="cluster-name">{cluster.name}</h2>}
      <Problem error={error} />
      {data && <Summary overview={data} clusterId={cluster.id} today={today} />}
      <ul className="rows tax-rows">
        {data?.properties.map((taxes) => (
          <TaxRow key={taxes.propertyId} taxes={taxes} today={today} />
        ))}
      </ul>
    </section>
  );
}

interface SummaryProps {
  overview: TaxOverview;
  clusterId: string;
  today: string;
}

function Summary({ overview: { properties, nextSeason }, clusterId, today }: SummaryProps) {
  const season = nearestSeason(properties);
  const worth = properties.filter(isWorthProtesting);
  const takenOff = properties.reduce((sum, taxes) => sum + valueTakenOff(taxes), 0);
  const saving = worth.reduce((sum, { case: taxCase }) => sum + (taxCase?.savings?.usually ?? 0), 0);
  if (!season) return null;
  return (
    <div className="tax-summary">
      <div>
        <p className="tax-says">
          {takenOff > 0 && t`You got ${wholeDollars(takenOff)} taken off your values. `}
          {worth.length === 0
            ? takenOff === 0 && t`Nothing here is worth protesting.`
            : t`${worth.length} of ${properties.length} ${worth.length === 1 ? 'looks' : 'look'} too high. Protesting could save about ${wholeDollars(saving)} a year.`}
        </p>
        <p className="soft">{seasonWords(season, nextSeason, today)}</p>
      </div>
      {worth.length > 0 && (
        <Link to={`/taxes/packets?${new URLSearchParams({ cluster: clusterId })}`} className="button quiet">
          {worth.length === 1 ? t`Print the packet` : t`Print every packet`}
        </Link>
      )}
    </div>
  );
}

function TaxRow({ taxes, today }: { taxes: PropertyTaxes<TaxCaseSummary>; today: string }) {
  const { homes } = useHomes();
  const home = homes?.find(({ id }) => id === taxes.propertyId);
  const { title, text } = standingWords(taxes, today);
  const { case: taxCase } = taxes;
  return (
    <li className={needsFiling(taxes) ? '' : 'off'}>
      {home && <HouseOnLot house={{ ...houseOf(home), trees: 'none' }} />}
      <span className="grow">
        <Link to={`/taxes/${taxes.propertyId}`} className="name">
          {nameOf(taxes)}
        </Link>
        <strong>{title}</strong>
        <span className="soft">{text}</span>
      </span>
      {taxCase && (
        <dl>
          <div>
            <dt>{t`County says`}</dt>
            <dd>{wholeDollars(taxCase.home.marketValue)}</dd>
          </div>
          <div>
            <dt>{t`Similar homes`}</dt>
            <dd>{taxCase.opinion === null ? '—' : wholeDollars(taxCase.opinion)}</dd>
          </div>
          {isWorthProtesting(taxes) && (
            <div>
              <dt>{t`Could save`}</dt>
              <dd>{tx`${wholeDollars(taxCase.savings?.usually ?? 0)} a year`}</dd>
            </div>
          )}
        </dl>
      )}
    </li>
  );
}
