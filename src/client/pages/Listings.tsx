import { type FormEvent, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import type { HomeProperty } from '../../shared/home.ts';
import type { Cluster } from '../../shared/records.ts';
import { roleAllows } from '../../shared/roles.ts';
import { t } from '../../shared/translate.ts';
import { useAccount } from '../account.tsx';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { nameOf, useHomes } from '../properties.ts';
import { SignOnLawn } from '../street/scenes.tsx';
import { Field, Problem } from '../ui/Field.tsx';
import { ListingRows } from '../ui/ListingRows.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';
import { UnitSelect } from '../ui/UnitSelect.tsx';

export function ListingsPage() {
  const { clusters } = useAccount();
  const { homes, error } = useHomes();
  const [params, setParams] = useSearchParams();
  const rentable = homes?.filter(({ role }) => roleAllows(role, 'manager')) ?? [];
  const chosen = params.get('for');
  const start = (propertyId: string) => setParams({ for: propertyId }, { replace: true });
  return (
    <Page title={t`Listings`} scene={<SignOnLawn />}>
      <p>{t`Write the ad for an empty place, and see how it reads. Then post it yourself, or have your AI do it.`}</p>
      <Problem error={error} />
      {rentable.length > 0 && chosen === null && (
        <p className="after">
          <button
            type="button"
            className="button"
            onClick={() => start(rentable[0]?.id ?? '')}
          >{t`Write a listing`}</button>
        </p>
      )}
      {rentable.length > 0 && chosen !== null && (
        <NewListing
          homes={rentable}
          chosen={rentable.find(({ id }) => id === chosen) ?? rentable[0]}
          startUnit={params.get('unit')}
          onChoose={start}
          onCancel={() => setParams({}, { replace: true })}
        />
      )}
      {clusters.map((cluster) => (
        <ClusterListings
          key={cluster.id}
          cluster={cluster}
          homes={homes ?? []}
          title={clusters.length > 1 ? cluster.name : t`Your listings`}
        />
      ))}
    </Page>
  );
}

interface NewListingProps {
  homes: HomeProperty[];
  chosen: HomeProperty | undefined;
  startUnit: string | null;
  onChoose: (propertyId: string) => void;
  onCancel: () => void;
}

function NewListing({ homes, chosen, startUnit, onChoose, onCancel }: NewListingProps) {
  const navigate = useNavigate();
  const [unitId, setUnitId] = useState(startUnit);
  const propertyId = chosen?.id;
  const { data: property } = useRead('get_property', chosen?.unitCount ? { propertyId } : null);
  const create = useAction(async () => {
    const { id } = await op('create_listing', { propertyId, unitId });
    navigate(`/listings/${id}`);
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void create.run();
  };
  return (
    <form className="inline-form new-listing" onSubmit={submit}>
      <Field label={t`Which place?`}>
        {(ids) => (
          <select
            {...ids}
            value={propertyId}
            onChange={(event) => {
              setUnitId(null);
              onChoose(event.target.value);
            }}
          >
            {homes.map((home) => (
              <option key={home.id} value={home.id}>
                {nameOf(home)}
              </option>
            ))}
          </select>
        )}
      </Field>
      <UnitSelect
        units={property?.units ?? []}
        value={unitId}
        onChange={setUnitId}
        whole={t`The whole place`}
      />
      <div className="form-actions">
        <button type="submit" className="button" disabled={create.isBusy}>
          {create.isBusy ? t`One moment…` : t`Start writing`}
        </button>
        <button type="button" className="text-button" onClick={onCancel}>{t`Cancel`}</button>
      </div>
      <Problem error={create.error} />
    </form>
  );
}

interface ClusterListingsProps {
  cluster: Cluster;
  homes: HomeProperty[];
  title: string;
}

function ClusterListings({ cluster, homes, title }: ClusterListingsProps) {
  const { data: listings, error } = useRead('list_listings', { clusterId: cluster.id });
  const nameFor = ({ propertyId, place }: { propertyId: string; place: { street: string } }) =>
    nameOf(homes.find(({ id }) => id === propertyId) ?? { street: place.street, nickname: null });
  return (
    <Section title={title}>
      <Problem error={error} />
      {listings?.length === 0 && <p className="nothing">{t`Nothing for rent right now. That’s good.`}</p>}
      {listings && <ListingRows listings={listings} nameFor={nameFor} />}
    </Section>
  );
}
