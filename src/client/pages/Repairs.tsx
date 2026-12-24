import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { localDate } from '../../shared/format.ts';
import type { Cluster } from '../../shared/records.ts';
import { plural, t } from '../../shared/translate.ts';
import { useAccount, useRole } from '../account.tsx';
import { useRead } from '../data.ts';
import { nameOf, useHomes } from '../properties.ts';
import { needsOwner } from '../repairs.ts';
import { tx } from '../rich.tsx';
import { ToolsOnLawn } from '../street/scenes.tsx';
import { Problem } from '../ui/Field.tsx';
import { Prices } from '../ui/Prices.tsx';
import { RepairForm } from '../ui/RepairForm.tsx';
import { RepairRows } from '../ui/RepairRows.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';
import { Vendors } from '../ui/Vendors.tsx';

export function RepairsPage() {
  const { clusters } = useAccount();
  const [params, setParams] = useSearchParams();
  const cluster = clusters.find(({ id }) => id === params.get('cluster')) ?? clusters[0];
  const { homes } = useHomes();
  const hasVisit = homes?.some(({ outside }) => outside.some(({ kind }) => kind === 'visit')) ?? false;
  if (!cluster) {
    return (
      <Page title={t`Repairs`}>
        <p>{t`Nothing is shared with you yet.`}</p>
      </Page>
    );
  }
  return (
    <Page title={t`Repairs`} scene={<ToolsOnLawn hasVisit={hasVisit} />}>
      {clusters.length > 1 && (
        <div className="toolbar">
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
        </div>
      )}
      <Repairs key={cluster.id} cluster={cluster} />
    </Page>
  );
}

function Repairs({ cluster }: { cluster: Cluster }) {
  const clusterId = cluster.id;
  const today = localDate(new Date());
  const { canWrite } = useRole(clusterId);
  const navigate = useNavigate();
  const [isAdding, setAdding] = useState(false);
  const { data: properties } = useRead('list_properties', { clusterId });
  const { data: repairs, error } = useRead('list_repairs', { clusterId });
  const nameFor = (id: string) => {
    const property = properties?.find((one) => one.id === id);
    return property && nameOf(property);
  };
  const open = repairs?.filter(({ status }) => status !== 'done') ?? [];
  const done = repairs?.filter(({ status }) => status === 'done') ?? [];
  const waiting = open.filter(needsOwner);
  const hasProperties = properties !== undefined && properties.length > 0;
  return (
    <>
      <Section
        title={waiting.length > 0 ? t`${plural(waiting.length, 'repair')} waiting on you` : t`To fix`}
        action={
          canWrite &&
          hasProperties &&
          !isAdding && (
            <button
              type="button"
              className="text-button"
              onClick={() => setAdding(true)}
            >{t`Add a repair`}</button>
          )
        }
      >
        <Problem error={error} />
        {isAdding && properties && (
          <RepairForm
            properties={properties}
            onSaved={(id) => navigate(`/repairs/${id}`)}
            onClose={() => setAdding(false)}
          />
        )}
        {properties?.length === 0 && (
          <p className="nothing">
            {tx`${canWrite ? <Link to="/properties/new">{t`Add a property`}</Link> : t`There are no properties`} first. What breaks there goes here.`}
          </p>
        )}
        {repairs && open.length === 0 && hasProperties && !isAdding && (
          <p className="nothing">{t`Nothing to fix. Enjoy it.`}</p>
        )}
        <RepairRows repairs={open} today={today} nameFor={nameFor} />
        {done.length > 0 && (
          <details className="more">
            <summary>{plural(done.length, 'finished repair')}</summary>
            <RepairRows repairs={done} today={today} nameFor={nameFor} />
          </details>
        )}
        {hasProperties && <StickerHint propertyId={properties[0]?.id ?? ''} count={properties.length} />}
      </Section>
      <div className="columns after-section">
        <Vendors clusterId={clusterId} canWrite={canWrite} />
        <Prices zip={properties?.[0]?.zip ?? ''} key={properties?.[0]?.zip ?? ''} />
      </div>
    </>
  );
}

/** One property goes straight there. With several, the way in is on each property's page. */
function StickerHint({ propertyId, count }: { propertyId: string; count: number }) {
  return (
    <p className="after-table">
      <Link
        to={count === 1 ? `/properties/${propertyId}/stickers` : '/properties'}
      >{t`Put a sticker inside each home`}</Link>
      <span className="soft">{t`, and whoever lives there can report what broke by pointing a phone at it.`}</span>
    </p>
  );
}
