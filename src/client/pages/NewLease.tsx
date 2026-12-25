import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { unitIn } from '../../shared/address.ts';
import { localDate } from '../../shared/format.ts';
import { t } from '../../shared/translate.ts';
import { useWritableClusters } from '../account.tsx';
import { op } from '../api.ts';
import { useRead } from '../data.ts';
import { emptyLease, fillInLease, foundInLease, homeInLease, leaseFields } from '../lease-draft.ts';
import { forEachOf } from '../many.ts';
import { houseOf, nameOf, useHomes } from '../properties.ts';
import { Field } from '../ui/Field.tsx';
import { fileUrl } from '../ui/FileThumb.tsx';
import { LeaseForm } from '../ui/LeaseForm.tsx';
import { LeaseRemarks } from '../ui/LeaseRemarks.tsx';
import { ReadLease, type ReadPaper } from '../ui/ReadLease.tsx';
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
  const [start] = useState(emptyLease);
  const [typed, setTyped] = useState(start);
  const [paper, setPaper] = useState<ReadPaper | null>(null);
  const [hasSwitched, setSwitched] = useState(false);
  const [isPaidUp, setPaidUp] = useState(true);
  const { data: property } = useRead('get_property', { propertyId });
  const place = places.find(({ id }) => id === propertyId);
  const units = property?.units ?? [];
  const unit =
    units.find(({ id }) => id === unitId) ??
    (paper?.read.street ? unitIn(paper.read.street, units) : undefined);
  const home = paper ? homeInLease(paper.read, places) : undefined;
  const takeIn = (found: ReadPaper) => {
    setPaper(found);
    setTyped((now) => fillInLease(now, start, found.read));
    const written = homeInLease(found.read, places);
    setSwitched(written !== undefined && written.id !== propertyId);
    if (!written) return;
    setPropertyId(written.id);
    // The lease says which unit, unless it doesn't.
    if (written.id !== propertyId) setUnitId(null);
  };
  const linkTo = (page: number) => {
    const [first, ...others] = paper?.files ?? [];
    if (!first) return undefined;
    const photo = [first, ...others][page - 1];
    return first.contentType === 'application/pdf'
      ? `${fileUrl(first.id)}#page=${page}`
      : photo && fileUrl(photo.id);
  };
  return (
    <Page
      title={t`New lease`}
      subtitle={place && nameOf(place)}
      back={RENT}
      {...(place ? { house: houseOf(place) } : {})}
      isAwake
    >
      {place && (
        <ReadLease clusterId={place.clusterId} propertyId={propertyId} onRead={takeIn}>
          {paper ? (
            <LeaseRemarks
              read={paper.read}
              today={today}
              endsOn={typed.endsOn}
              homeName={home ? nameOf(home) : null}
              hasSwitched={hasSwitched && home?.id === propertyId}
              onStillThere={() => setTyped({ ...typed, endsOn: '' })}
            />
          ) : undefined}
        </ReadLease>
      )}
      <LeaseForm
        typed={typed}
        onChange={setTyped}
        save={t`Add the lease`}
        {...(paper?.read.problem === null && { found: foundInLease(typed, start, paper.read), linkTo })}
        onSave={async () => {
          const { id } = await op('create_lease', {
            propertyId,
            ...(unit ? { unitId: unit.id } : {}),
            ...leaseFields(typed),
            ...(isPaidUp ? {} : { countFrom: typed.startsOn }),
            today,
          });
          // The lease is in the books by now. A paper that stays behind is still with the property.
          await forEachOf(paper?.files ?? [], ({ id: fileId }) =>
            op('update_file', { fileId, leaseId: id }),
          ).catch(console.error);
          navigate(`/leases/${id}`);
        }}
        more={
          typed.startsOn !== '' &&
          typed.startsOn < `${today.slice(0, 7)}-01` && (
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
        <UnitSelect units={units} value={unit?.id ?? null} onChange={setUnitId} />
      </LeaseForm>
    </Page>
  );
}
