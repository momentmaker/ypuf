import { useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { namesUnit, unitIn } from '../../shared/address.ts';
import { unitWords } from '../../shared/buildings.ts';
import { localDate } from '../../shared/format.ts';
import { t } from '../../shared/translate.ts';
import { useWritableClusters } from '../account.tsx';
import { op } from '../api.ts';
import { asApiError, useRead } from '../data.ts';
import { splitName } from '../file-names.ts';
import {
  asWritten,
  emptyLease,
  fillInLease,
  foundInLease,
  homeInLease,
  leaseFields,
} from '../lease-draft.ts';
import { sendAll } from '../many.ts';
import { houseOf, nameOf, useHomes } from '../properties.ts';
import { Field } from '../ui/Field.tsx';
import { LeaseForm } from '../ui/LeaseForm.tsx';
import { LeasePage } from '../ui/LeasePage.tsx';
import { LeaseRemarks } from '../ui/LeaseRemarks.tsx';
import { ReadLease, type ReadPaper } from '../ui/ReadLease.tsx';
import { Page } from '../ui/Shell.tsx';
import { UnitSelect } from '../ui/UnitSelect.tsx';
import { upload } from '../uploads.ts';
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

interface Picked {
  propertyId: string;
  unitId: string | null;
}

/** A phone calls photos something like "IMG_4501.jpg". */
const asPages = (files: File[]): File[] =>
  files.length === 1
    ? files
    : files.map(
        (file, i) =>
          new File([file], `Lease, page ${i + 1}${splitName(file.name).ending}`, { type: file.type }),
      );

/** The lease is in the books by now, so this only says why its paper isn't. */
async function keepPaper(files: File[], clusterId: string, leaseId: string): Promise<string | null> {
  try {
    await sendAll(asPages(files), (file) => upload(file, { clusterId, leaseId, kind: 'document' }));
    return null;
  } catch (error) {
    return asApiError(error).message;
  }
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
  /** What was picked when the lease came back, and how the form looked before anybody typed in it. */
  const [before, setBefore] = useState<Picked | null>(null);
  const untouched = useRef(start);
  const [isPaidUp, setPaidUp] = useState(true);
  const { data: property } = useRead('get_property', { propertyId });
  const place = places.find(({ id }) => id === propertyId);
  const units = property?.units ?? [];
  const home = paper ? homeInLease(paper.read, places) : undefined;
  // Another building can have a unit with the same name.
  const written = home?.id === propertyId ? paper?.read.street : null;
  const unit = units.find(({ id }) => id === unitId) ?? (written ? unitIn(written, units) : undefined);
  const now = useRef<Picked>({ propertyId, unitId: null });
  now.current = { propertyId, unitId: unit?.id ?? null };
  const takeIn = (found: ReadPaper) => {
    const says = asWritten(start, found.read);
    const was = untouched.current;
    untouched.current = says;
    setTyped((current) => fillInLease(current, was, says));
    setPaper(found);
    setBefore(now.current);
    const itsHome = homeInLease(found.read, places);
    if (!itsHome) return;
    const isElsewhere = itsHome.id !== now.current.propertyId;
    if (isElsewhere || namesUnit(found.read.street ?? '')) setUnitId(null);
    setPropertyId(itsHome.id);
  };
  const isOther =
    before !== null &&
    (before.propertyId !== propertyId || (before.unitId !== null && before.unitId !== unit?.id));
  const switchedTo =
    isOther && home?.id === propertyId
      ? [nameOf(home), ...(unit ? [unitWords(unit.name)] : [])].join(t`, `)
      : null;
  return (
    <Page
      title={t`New lease`}
      subtitle={place && nameOf(place)}
      back={RENT}
      {...(place ? { house: houseOf(place) } : {})}
      isAwake
    >
      <ReadLease onRead={takeIn}>
        {paper ? (
          <LeaseRemarks
            read={paper.read}
            leftOut={paper.leftOut}
            today={today}
            endsOn={typed.endsOn}
            isKnown={home !== undefined}
            switchedTo={switchedTo}
            onStillThere={() => setTyped({ ...typed, endsOn: '' })}
          />
        ) : undefined}
      </ReadLease>
      <LeaseForm
        typed={typed}
        onChange={setTyped}
        save={t`Add the lease`}
        {...(paper?.read.problem === null && {
          found: foundInLease(typed, start, paper.read),
          showPage: (page: number) => {
            const picture = paper.pages[page - 1];
            return picture && <LeasePage page={page} picture={picture} />;
          },
        })}
        onSave={async () => {
          const { id } = await op('create_lease', {
            propertyId,
            ...(unit ? { unitId: unit.id } : {}),
            ...leaseFields(typed),
            ...(isPaidUp ? {} : { countFrom: typed.startsOn }),
            today,
          });
          const problem = place && paper ? await keepPaper(paper.files, place.clusterId, id) : null;
          navigate(`/leases/${id}`, { state: { paperProblem: problem } });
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
