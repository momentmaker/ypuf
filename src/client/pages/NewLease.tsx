import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { namesUnit, unitIn } from '../../shared/address.ts';
import { unitWords } from '../../shared/buildings.ts';
import { localDate } from '../../shared/format.ts';
import { t } from '../../shared/translate.ts';
import { useWritableClusters } from '../account.tsx';
import { op } from '../api.ts';
import { leaseFor } from '../applicant-draft.ts';
import { asApiError, useRead } from '../data.ts';
import { splitName } from '../file-names.ts';
import {
  asWritten,
  emptyLease,
  fillInLease,
  firstRentField,
  foundInLease,
  homeInLease,
  leaseFields,
  type TypedLease,
} from '../lease-draft.ts';
import { sendAll } from '../many.ts';
import { houseOf, nameOf, useHomes } from '../properties.ts';
import { namesOf, stillThere } from '../rent.ts';
import { tx } from '../rich.tsx';
import { Field } from '../ui/Field.tsx';
import { LitWindow } from '../ui/Icon.tsx';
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
  const applicationId = params.get('application');
  const {
    data: application,
    error: applicationError,
    reload: again,
  } = useRead('get_application', applicationId === null ? null : { applicationId });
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
  if (applicationId !== null && !application) {
    return applicationError ? (
      <Failed error={applicationError} onRetry={again} />
    ) : (
      <Page title={t`New lease`}>{null}</Page>
    );
  }
  return (
    <NewLease
      places={places}
      startAt={asked?.id ?? first.id}
      startUnit={params.get('unit')}
      startWith={application ? leaseFor(application) : emptyLease()}
      back={asked ? { to: `/properties/${asked.id}`, label: nameOf(asked) } : RENT}
    />
  );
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
  /** From the people who got a yes. Otherwise empty. */
  startWith: TypedLease;
  back: typeof RENT;
}

function NewLease({ places, startAt, startUnit, startWith, back }: NewLeaseProps) {
  const today = localDate(new Date());
  const navigate = useNavigate();
  /** What the owner picked, or came here for. */
  const [chosen, setChosen] = useState<Picked>({ propertyId: startAt, unitId: startUnit });
  /** The rental that the lease is for, until the owner picks one themselves. */
  const [leaseHomeId, setLeaseHomeId] = useState<string | null>(null);
  /** Picked after the lease was read, so it counts more than the one that the lease names. */
  const [laterUnitId, setLaterUnitId] = useState<string | null>(null);
  const [start] = useState(startWith);
  const [typed, setTyped] = useState(start);
  const [paper, setPaper] = useState<ReadPaper | null>(null);
  const [isReading, setReading] = useState(false);
  /** How the form looked before anybody typed in it. */
  const untouched = useRef(start);
  const [isPaidUp, setPaidUp] = useState(true);
  const propertyId = leaseHomeId ?? chosen.propertyId;
  const { data: property } = useRead('get_property', { propertyId });
  const place = places.find(({ id }) => id === propertyId);
  const { data: leases, reload: lookAgain } = useRead(
    'list_leases',
    place ? { clusterId: place.clusterId, today } : null,
  );
  // Their lease opens in another tab, so that nothing typed here is lost.
  useEffect(() => {
    window.addEventListener('focus', lookAgain);
    return () => window.removeEventListener('focus', lookAgain);
  }, [lookAgain]);
  const units = property?.units ?? [];
  const home = paper ? homeInLease(paper.read, places) : undefined;
  // Another building can have a unit with the same name.
  const written = home?.id === propertyId ? (paper?.read.street ?? '') : '';
  const usualUnit = namesUnit(written)
    ? unitIn(written, units)
    : units.find(({ id }) => id === chosen.unitId);
  const unit = units.find(({ id }) => id === laterUnitId) ?? usualUnit;
  const startedEarlier = typed.startsOn !== '' && typed.startsOn < `${today.slice(0, 7)}-01`;
  const inTheWay = stillThere(leases ?? [], { propertyId, unitId: unit?.id ?? null }, typed.startsOn, today);
  const takeIn = (found: ReadPaper) => {
    const says = asWritten(start, found.read);
    const was = untouched.current;
    untouched.current = says;
    setTyped((current) => fillInLease(current, was, says));
    setPaper(found);
    setLeaseHomeId(homeInLease(found.read, places)?.id ?? null);
    setLaterUnitId(null);
  };
  const pickRental = (id: string) => {
    setChosen({ propertyId: id, unitId: null });
    setLeaseHomeId(null);
    setLaterUnitId(null);
  };
  const pickUnit = (id: string | null) => {
    setChosen({ propertyId, unitId: id });
    setLaterUnitId(id);
  };
  const isOtherUnit = chosen.unitId !== null && unit !== undefined && unit.id !== chosen.unitId;
  const hasSwitched = propertyId !== chosen.propertyId || (isOtherUnit && laterUnitId === null);
  const switchedTo =
    home?.id === propertyId && hasSwitched
      ? [nameOf(home), ...(unit ? [unitWords(unit.name)] : [])].join(t`, `)
      : null;
  return (
    <Page
      title={t`New lease`}
      subtitle={place && nameOf(place)}
      back={back}
      {...(place ? { house: houseOf(place) } : {})}
      isAwake
    >
      <ReadLease onRead={takeIn} onBusy={setReading}>
        {paper ? (
          <LeaseRemarks
            read={paper.read}
            fileCount={paper.files.length}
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
        asksForFirst={!isPaidUp || !startedEarlier}
        waitWords={isReading ? t`Reading the lease…` : undefined}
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
            ...firstRentField(typed),
            ...(isPaidUp ? {} : { countFrom: typed.startsOn }),
            today,
          });
          const problem = place && paper ? await keepPaper(paper.files, place.clusterId, id) : null;
          navigate(`/leases/${id}`, { state: { paperProblem: problem } });
        }}
        more={
          <>
            {startedEarlier && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={isPaidUp}
                  onChange={(event) => setPaidUp(event.target.checked)}
                />
                {t`Everything before this month is paid`}
              </label>
            )}
            {inTheWay && (
              <p className="hint doubt" role="status">
                <LitWindow />
                <span>{tx`${namesOf(inTheWay.tenants)} will still live there by then, as far as ypuf knows. Did they leave? Note it on ${<a href={`/leases/${inTheWay.renewedById ?? inTheWay.id}`} target="_blank" rel="noreferrer">{t`their lease`}</a>} first, so ypuf stops counting their rent.`}</span>
              </p>
            )}
          </>
        }
      >
        {places.length > 1 && (
          <Field label={t`Which rental?`}>
            {(ids) => (
              <select {...ids} value={propertyId} onChange={(event) => pickRental(event.target.value)}>
                {places.map((one) => (
                  <option key={one.id} value={one.id}>
                    {nameOf(one)}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
        <UnitSelect units={units} value={unit?.id ?? null} onChange={pickUnit} />
      </LeaseForm>
    </Page>
  );
}
