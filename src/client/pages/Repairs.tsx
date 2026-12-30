import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { localDate } from '../../shared/format.ts';
import type { Cluster } from '../../shared/records.ts';
import { plural, t } from '../../shared/translate.ts';
import { useRole } from '../account.tsx';
import { useRead } from '../data.ts';
import { repairsHeading } from '../headings.ts';
import { nameOf } from '../properties.ts';
import { tx } from '../rich.tsx';
import { ClusterSelect, useChosenCluster } from '../ui/ClusterSelect.tsx';
import { Fold, Folds } from '../ui/Fold.tsx';
import { NotLoaded } from '../ui/NotLoaded.tsx';
import { Prices } from '../ui/Prices.tsx';
import { RepairForm } from '../ui/RepairForm.tsx';
import { RepairRows } from '../ui/RepairRows.tsx';
import { Page } from '../ui/Shell.tsx';
import { Vendors } from '../ui/Vendors.tsx';

export function RepairsPage() {
  const cluster = useChosenCluster();
  if (!cluster) {
    return (
      <Page title={t`Repairs`}>
        <p>{t`Nothing is shared with you yet.`}</p>
      </Page>
    );
  }
  return <Repairs key={cluster.id} cluster={cluster} />;
}

function Repairs({ cluster }: { cluster: Cluster }) {
  const clusterId = cluster.id;
  const today = localDate(new Date());
  const { canWrite } = useRole(clusterId);
  const navigate = useNavigate();
  const [isAdding, setAdding] = useState(false);
  const { data: properties } = useRead('list_properties', { clusterId });
  const read = useRead('list_repairs', { clusterId });
  const { data: repairs } = read;
  const nameFor = (id: string) => {
    const property = properties?.find((one) => one.id === id);
    return property && nameOf(property);
  };
  const open = repairs?.filter(({ status }) => status !== 'done') ?? [];
  const done = repairs?.filter(({ status }) => status === 'done') ?? [];
  const hasProperties = properties !== undefined && properties.length > 0;
  const zip = properties?.[0]?.zip ?? '';
  return (
    <Page title={t`Repairs`} heading={repairs && repairsHeading(repairs)}>
      <ClusterSelect value={clusterId} />
      <NotLoaded reads={[read]} />
      {properties?.length === 0 && (
        <p className="nothing">
          {tx`${canWrite ? <Link to="/properties/new">{t`Add a property`}</Link> : t`There are no properties`} first. What breaks there goes here.`}
        </p>
      )}
      <RepairRows repairs={open} today={today} canWrite={canWrite} nameFor={nameFor} />
      {isAdding && properties && (
        <RepairForm
          properties={properties}
          onSaved={(id) => navigate(`/repairs/${id}`)}
          onClose={() => setAdding(false)}
        />
      )}
      {canWrite && hasProperties && !isAdding && (
        <p className="after">
          <button
            type="button"
            className="button quiet"
            onClick={() => setAdding(true)}
          >{t`Add a repair`}</button>
        </p>
      )}
      <Vendors clusterId={clusterId} canWrite={canWrite} />
      <div className="after-section">
        <Folds>
          {done.length > 0 && (
            <Fold title={t`Fixed`} answer={plural(done.length, 'finished repair')}>
              <RepairRows repairs={done} today={today} canWrite={canWrite} nameFor={nameFor} />
            </Fold>
          )}
          {hasProperties && (
            <Fold title={t`Tenants can report it`} answer={t`With a sticker inside each home`}>
              <StickerHint propertyId={properties[0]?.id ?? ''} count={properties.length} />
            </Fold>
          )}
          <Fold title={t`What it should cost`} answer={t`What other landlords nearby paid`}>
            <Prices zip={zip} key={zip} />
          </Fold>
        </Folds>
      </div>
    </Page>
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
