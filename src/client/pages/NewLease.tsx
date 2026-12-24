import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { localDate } from '../../shared/format.ts';
import { t } from '../../shared/translate.ts';
import { useWritableClusters } from '../account.tsx';
import { op } from '../api.ts';
import { useRead } from '../data.ts';
import { houseOf, nameOf, useHomes } from '../properties.ts';
import { Field } from '../ui/Field.tsx';
import { emptyLease, LeaseForm, leaseFields } from '../ui/LeaseForm.tsx';
import { Page } from '../ui/Shell.tsx';
import { UnitSelect } from '../ui/UnitSelect.tsx';
import { Failed } from './Failed.tsx';

const RENT = { to: '/rent', label: t`Rent` };

export function NewLeasePage() {
  const clusters = useWritableClusters();
  const { homes, error, reload } = useHomes();
  const [params] = useSearchParams();
  if (!homes) {
    return error ? <Failed error={error} onRetry={reload} /> : <Page title={t`New lease`}>{null}</Page>;
  }
  const places = homes.filter(({ clusterId }) => clusters.some(({ id }) => id === clusterId));
  const [first] = places;
  if (!first) {
    return (
      <Page title={t`New lease`} back={RENT}>
        <p>{t`A lease needs a rental first.`}</p>
        <p className="after">
          <Link to="/properties/new" className="button">{t`Add a property`}</Link>
        </p>
      </Page>
    );
  }
  const asked = places.find(({ id }) => id === params.get('property'));
  return <NewLease places={places} startAt={asked?.id ?? first.id} startUnit={params.get('unit')} />;
}

interface NewLeaseProps {
  places: NonNullable<ReturnType<typeof useHomes>['homes']>;
  startAt: string;
  startUnit: string | null;
}

function NewLease({ places, startAt, startUnit }: NewLeaseProps) {
  const today = localDate(new Date());
  const navigate = useNavigate();
  const [propertyId, setPropertyId] = useState(startAt);
  const [unitId, setUnitId] = useState(startUnit);
  const [isPaidUp, setPaidUp] = useState(true);
  const { data: property } = useRead('get_property', { propertyId });
  const place = places.find(({ id }) => id === propertyId);
  const hasUnit = property?.units.some(({ id }) => id === unitId) ?? false;
  return (
    <Page
      title={t`New lease`}
      subtitle={place && nameOf(place)}
      back={RENT}
      {...(place ? { house: houseOf(place) } : {})}
      isAwake
    >
      <LeaseForm
        start={emptyLease()}
        save={t`Add the lease`}
        onSave={async (typed) => {
          const { id } = await op('create_lease', {
            propertyId,
            ...(hasUnit ? { unitId } : {}),
            ...leaseFields(typed),
            ...(isPaidUp ? {} : { countFrom: typed.startsOn }),
            today,
          });
          navigate(`/leases/${id}`);
        }}
        more={({ startsOn }) =>
          startsOn !== '' &&
          startsOn < `${today.slice(0, 7)}-01` && (
            <label className="check">
              <input
                type="checkbox"
                checked={isPaidUp}
                onChange={(event) => setPaidUp(event.target.checked)}
              />
              {t`Everything before this month is paid`}
            </label>
          )
        }
      >
        {places.length > 1 && (
          <Field label={t`Which rental?`}>
            {(ids) => (
              <select {...ids} value={propertyId} onChange={(event) => setPropertyId(event.target.value)}>
                {places.map((one) => (
                  <option key={one.id} value={one.id}>
                    {nameOf(one)}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
        <UnitSelect units={property?.units ?? []} value={hasUnit ? unitId : null} onChange={setUnitId} />
      </LeaseForm>
    </Page>
  );
}
