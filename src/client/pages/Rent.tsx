import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { placeWords, unitWords } from '../../shared/buildings.ts';
import { localDate, wholeAmount } from '../../shared/format.ts';
import { dollars, toCents } from '../../shared/money.ts';
import type { Cluster, Lease, Property } from '../../shared/records.ts';
import type { PastRent } from '../../shared/rent-history.ts';
import { plural, t } from '../../shared/translate.ts';
import { useRole } from '../account.tsx';
import { useRead } from '../data.ts';
import { colorsOf } from '../doors.ts';
import { rentHeading } from '../headings.ts';
import { noteDone } from '../just-done.ts';
import { backToRent, bankPath, newLeasePath, newListingPath } from '../links.ts';
import { nameOf } from '../properties.ts';
import {
  hasLeft,
  householdOf,
  inOrder,
  leavingWords,
  namesOf,
  rentsOf,
  termWords,
  whenWords,
  whoOwesFirst,
} from '../rent.ts';
import { tx } from '../rich.tsx';
import { DoorPicture } from '../street/DoorPicture.tsx';
import { ClusterSelect, useChosenCluster } from '../ui/ClusterSelect.tsx';
import { DeadlineRow } from '../ui/DeadlineRow.tsx';
import { Amount, DrawnRow, DrawnRows } from '../ui/DrawnRow.tsx';
import { Problem } from '../ui/Field.tsx';
import { NotLoaded } from '../ui/NotLoaded.tsx';
import { PaidButton } from '../ui/PaidButton.tsx';
import { RemindAboutLease } from '../ui/RemindByText.tsx';
import { RentMonths, RentMonthsKey } from '../ui/RentMonths.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';
import { Thing } from '../ui/Thing.tsx';
import { YearSteps } from '../ui/YearSteps.tsx';

export function RentPage() {
  const cluster = useChosenCluster();
  if (!cluster) {
    return (
      <Page title={t`Rent`}>
        <p>{t`Nothing is shared with you yet.`}</p>
      </Page>
    );
  }
  return <Rent key={cluster.id} cluster={cluster} />;
}

interface Vacancy {
  key: string;
  name: string;
  propertyId: string;
  unitId: string | null;
}

/** Rentals that nobody has a lease for now. */
function vacanciesIn(properties: Property[], leases: Lease[], today: string): Vacancy[] {
  const isTaken = (propertyId: string, unitId: string | null) =>
    leases.some(
      (lease) =>
        lease.propertyId === propertyId &&
        !hasLeft(lease, today) &&
        (lease.unitId === null || lease.unitId === unitId),
    );
  return properties.flatMap((property) => {
    const { id, units, kind } = property;
    if (kind === 'land') return [];
    const places = units.length === 0 ? [null] : units;
    return places
      .filter((unit) => !isTaken(id, unit?.id ?? null))
      .map((unit) => ({
        key: unit?.id ?? id,
        name: unit === null ? nameOf(property) : `${nameOf(property)}, ${unitWords(unit.name)}`,
        propertyId: id,
        unitId: unit?.id ?? null,
      }));
  });
}

function Rent({ cluster }: { cluster: Cluster }) {
  const today = localDate(new Date());
  const { canWrite } = useRole(cluster.id);
  const now = useRead('list_leases', { clusterId: cluster.id, today });
  // A row stays where it is when its rent comes in, so nobody taps the next one by accident. What was loaded on an
  // earlier visit doesn't count, because somebody may have paid since.
  const [fromBefore] = useState(now.data);
  const [order, setOrder] = useState<string[] | null>(null);
  if (now.data && now.data !== fromBefore && order === null) {
    setOrder(whoOwesFirst(now.data).map(({ id }) => id));
  }
  const leases = now.data && (order ? inOrder(now.data, order) : whoOwesFirst(now.data));
  // A door keeps its color from the page of the money, and its windows go back over a renewal.
  const ever = useRead('list_leases', { clusterId: cluster.id, today, includePast: true });
  const all = ever.data ?? [];
  const { data: properties } = useRead('list_properties', { clusterId: cluster.id });
  const vacancies = leases && properties ? vacanciesIn(properties, leases, today) : [];
  const deadlines = leases?.flatMap((lease) => lease.deadlines.map((one) => ({ lease, ...one }))) ?? [];
  const colors = colorsOf(all, today);
  const hasNoRentals = properties?.length === 0;
  return (
    <Page title={t`Rent`} heading={ever.data && !hasNoRentals ? rentHeading(all, today) : undefined}>
      <ClusterSelect value={cluster.id} />
      <NotLoaded reads={[now, ever]} />
      {hasNoRentals && <p className="nothing">{t`Add a property first. Then its lease goes here.`}</p>}
      <DrawnRows>
        {leases?.map((lease) => (
          <LeaseRow
            key={lease.id}
            lease={lease}
            nth={colors.get(householdOf(lease)) ?? null}
            rents={rentsOf(lease, all)}
            today={today}
            canWrite={canWrite}
          />
        ))}
        {vacancies.map(({ key, name, propertyId, unitId }) => (
          <DrawnRow
            key={key}
            picture={<DoorPicture nth={null} />}
            name={name}
            about={t`Nobody lives here`}
            side={
              canWrite && (
                <>
                  <Link
                    className="text-button"
                    to={newListingPath(propertyId, unitId)}
                  >{t`Find a tenant`}</Link>
                  <Link
                    className="text-button"
                    to={newLeasePath(propertyId, unitId)}
                    state={backToRent(cluster.id)}
                  >{t`Add the lease`}</Link>
                </>
              )
            }
          />
        ))}
      </DrawnRows>
      <RentMonthsKey rents={leases?.flatMap((lease) => rentsOf(lease, all)) ?? []} />
      {canWrite && !hasNoRentals && (
        <p className="after">
          <Link
            to="/leases/new"
            state={backToRent(cluster.id)}
            className="button quiet"
          >{t`Add a lease`}</Link>
        </p>
      )}
      {deadlines.length > 0 && (
        <Section title={t`Coming up`}>
          <ul className="rows">
            {deadlines
              .toSorted((a, b) => a.due.localeCompare(b.due))
              .map(({ lease, ...one }) => (
                <DeadlineRow
                  key={`${lease.id} ${one.kind}`}
                  deadline={one}
                  lease={lease}
                  today={today}
                  isNamed
                />
              ))}
          </ul>
        </Section>
      )}
      <Bank clusterId={cluster.id} today={today} canWrite={canWrite} />
      <div className="after-section">
        <Earlier clusterId={cluster.id} today={today} current={leases} />
        {properties && !hasNoRentals && <Received clusterId={cluster.id} properties={properties} />}
      </div>
    </Page>
  );
}

interface EarlierProps {
  clusterId: string;
  today: string;
  current: Lease[] | undefined;
}

/** Leases that are over and settled. */
function Earlier({ clusterId, today, current }: EarlierProps) {
  const [isOpen, setOpen] = useState(false);
  const { data, error } = useRead('list_leases', isOpen ? { clusterId, today, includePast: true } : null);
  const earlier = data?.filter(({ id }) => !current?.some((lease) => lease.id === id));
  return (
    <details className="more" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{t`Earlier leases`}</summary>
      <Problem error={error} />
      {earlier?.length === 0 && <p className="nothing">{t`None yet.`}</p>}
      <ul className="rows">
        {earlier?.map((lease) => (
          <li key={lease.id} className="row">
            <span className="grow">
              <Link to={`/leases/${lease.id}`} state={backToRent(lease.clusterId)} className="name">
                {namesOf(lease.tenants)}
              </Link>
              <span className="soft">{placeWords(lease.place)}</span>
            </span>
            <span className="soft">{termWords(lease, today)}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

interface LeaseRowProps {
  lease: Lease;
  /** Which color the door has. Null once they left and owe nothing. */
  nth: number | null;
  rents: PastRent[];
  today: string;
  canWrite: boolean;
}

function LeaseRow({ lease, nth, rents, today, canWrite }: LeaseRowProps) {
  const { balance, isLate, tenants } = lease;
  const isOpen = toCents(balance) > 0;
  const who = namesOf(tenants);
  return (
    <DrawnRow
      picture={<DoorPicture nth={nth} isLit={isLate} />}
      name={
        <Link to={`/leases/${lease.id}`} state={backToRent(lease.clusterId)}>
          {who}
        </Link>
      }
      about={
        <>
          {placeWords(lease.place)}
          {hasLeft(lease, today) && t`, moved out`}
          {leavingWords(lease, today)}
        </>
      }
      middle={<RentMonths rents={rents} />}
      side={
        <>
          <Amount note={whenWords(lease, today)} isLate={isLate}>
            {isOpen && wholeAmount(balance)}
          </Amount>
          {canWrite && isOpen && (
            <PaidButton
              leaseId={lease.id}
              amount={balance}
              today={today}
              about={who}
              onFinish={({ words, undo }) =>
                noteDone({ words: t`${words} from ${who}.`, ...(undo && { undo }) })
              }
            />
          )}
          {canWrite && isLate && lease.movedOutOn === null && (
            <RemindAboutLease lease={lease} today={today} />
          )}
        </>
      }
    />
  );
}

function Bank({ clusterId, today, canWrite }: { clusterId: string; today: string; canWrite: boolean }) {
  const { data } = useRead('list_bank_lines', { clusterId, today });
  if (!data || (!canWrite && data.open === 0)) return null;
  const { open } = data;
  const known = data.lines.filter(({ suggestion }) => suggestion?.isSure).length;
  const words = known === open ? t`ypuf already knows all of them` : t`ypuf already knows ${known}`;
  return (
    <DrawnRows>
      <DrawnRow
        picture={<Thing name="bank" />}
        name={open === 0 ? t`From your bank` : t`${plural(open, 'line')} to look at`}
        about={open === 0 ? t`Give ypuf a statement, and it finds who paid.` : known > 0 && words}
        side={
          <Link
            to={bankPath(clusterId)}
            state={backToRent(clusterId)}
            className={open === 0 ? 'button quiet' : 'do'}
          >
            {open === 0 ? t`Add a statement` : t`Go through them`}
          </Link>
        }
      />
    </DrawnRows>
  );
}

function Received({ clusterId, properties }: { clusterId: string; properties: Property[] }) {
  const [params] = useSearchParams();
  const year = Number(params.get('year')) || new Date().getFullYear();
  const { data, error } = useRead('summarize_rent', { clusterId, year });
  const received = new Map(data?.properties.map((one) => [one.propertyId, one.received]));
  const paying = properties.filter(({ id }) => received.has(id));
  return (
    <details className="more" open={params.has('year')}>
      <summary>{t`What came in, year by year`}</summary>
      <YearSteps year={year} />
      <Problem error={error} />
      {data && paying.length === 0 && <p className="nothing">{tx`Nothing recorded in ${year}.`}</p>}
      {data && paying.length > 0 && (
        <table className="sheet year">
          <thead className="unseen">
            <tr>
              <th scope="col">{t`Property`}</th>
              <th scope="col">{t`Received`}</th>
            </tr>
          </thead>
          <tbody>
            {paying.map((property) => (
              <tr key={property.id}>
                <th scope="row">
                  <Link to={`/properties/${property.id}`}>{nameOf(property)}</Link>
                </th>
                <td className="number">{dollars(received.get(property.id) ?? '0.00')}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="sum">
              <th scope="row">{t`Rents received, line 3 of Schedule E`}</th>
              <td className="number">{dollars(data.total)}</td>
            </tr>
          </tfoot>
        </table>
      )}
    </details>
  );
}
