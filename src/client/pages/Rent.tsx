import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { placeWords, unitWords } from '../../shared/buildings.ts';
import { localDate, monthName } from '../../shared/format.ts';
import { dollars, fromCents, toCents } from '../../shared/money.ts';
import type { Cluster, Lease, Property } from '../../shared/records.ts';
import { plural, t } from '../../shared/translate.ts';
import { useAccount, useRole } from '../account.tsx';
import { useAction, useRead } from '../data.ts';
import { backToRent, newLeasePath, newListingPath } from '../links.ts';
import { nameOf } from '../properties.ts';
import { hasLeft, isRunning, leavingWords, namesOf, standingWords, termWords } from '../rent.ts';
import { tx } from '../rich.tsx';
import { FrontDoors, type Porch } from '../street/scenes.tsx';
import { DeadlineRow } from '../ui/DeadlineRow.tsx';
import { Problem } from '../ui/Field.tsx';
import { LitWindow } from '../ui/Icon.tsx';
import type { Finished } from '../ui/NeedAction.tsx';
import { PaidButton } from '../ui/PaidButton.tsx';
import { RemindAboutLease } from '../ui/RemindByText.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';
import { YearSteps } from '../ui/YearSteps.tsx';

export function RentPage() {
  const { clusters } = useAccount();
  const [params] = useSearchParams();
  const cluster = clusters.find(({ id }) => id === params.get('cluster')) ?? clusters[0];
  if (!cluster) {
    return (
      <Page title={t`Rent`}>
        <p>{t`Nothing is shared with you yet.`}</p>
      </Page>
    );
  }
  return <Rent key={cluster.id} cluster={cluster} clusters={clusters} />;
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

/** One door for each home that somebody lives in. The light is also on for rent from before a renewal. */
function porchesOf(leases: Lease[], today: string): Porch[] {
  const isLateAt = ({ propertyId, unitId }: Lease) =>
    leases.some(
      (one) => one.isLate && !hasLeft(one, today) && one.propertyId === propertyId && one.unitId === unitId,
    );
  return leases
    .filter((lease) => isRunning(lease, today))
    .map((lease) => ({ id: lease.id, isLate: isLateAt(lease) }));
}

const sum = (amounts: string[]) => amounts.reduce((cents, amount) => cents + toCents(amount), 0);

function Rent({ cluster, clusters }: { cluster: Cluster; clusters: Cluster[] }) {
  const today = localDate(new Date());
  const { canWrite } = useRole(cluster.id);
  const [, setParams] = useSearchParams();
  const [done, setDone] = useState<(Finished & { who: string }) | null>(null);
  const { data: leases, error, reload } = useRead('list_leases', { clusterId: cluster.id, today });
  const { data: properties } = useRead('list_properties', { clusterId: cluster.id });
  const undo = useAction(async (last: Finished) => {
    await last.undo?.();
    setDone(null);
  });
  // Somebody can pay this month's rent and then move out or renew.
  const { data: every } = useRead('list_leases', { clusterId: cluster.id, today, includePast: true });
  const due = sum(every?.map(({ thisMonth }) => thisMonth.due) ?? []);
  const paid = sum(every?.map(({ thisMonth }) => thisMonth.paid) ?? []);
  const vacancies = leases && properties ? vacanciesIn(properties, leases, today) : [];
  const deadlines = leases?.flatMap((lease) => lease.deadlines.map((one) => ({ lease, ...one }))) ?? [];
  const porches = porchesOf(leases ?? [], today);
  return (
    <Page title={t`Rent`} scene={porches.length > 0 && <FrontDoors porches={porches} />}>
      <div className="toolbar">
        {clusters.length > 1 && (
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
        )}
        {due > 0 && (
          <p className="total lead">
            {tx`${<strong>{dollars(fromCents(paid))}</strong>} of ${dollars(fromCents(due))} is in for ${monthName(today)}`}
          </p>
        )}
        {canWrite && (
          <Link
            to="/leases/new"
            state={backToRent(cluster.id)}
            className="button quiet last"
          >{t`Add a lease`}</Link>
        )}
      </div>
      <p className="status" role="status">
        {done && (
          <>
            {tx`${done.words} from ${done.who}.`}{' '}
            <button
              type="button"
              className="text-button"
              disabled={undo.isBusy}
              onClick={() => undo.run(done)}
            >{t`Undo`}</button>
          </>
        )}
      </p>
      <Problem error={undo.error ?? error} />
      {error && !leases && (
        <button type="button" className="button quiet" onClick={reload}>{t`Try again`}</button>
      )}
      {leases && properties?.length === 0 && (
        <p className="nothing">{t`Add a property first. Then its lease goes here.`}</p>
      )}
      <ul className="rows">
        {leases?.map((lease) => (
          <LeaseRow
            key={lease.id}
            lease={lease}
            today={today}
            canWrite={canWrite}
            onFinish={(finished) => setDone({ ...finished, who: namesOf(lease.tenants) })}
          />
        ))}
        {vacancies.map(({ key, name, propertyId, unitId }) => (
          <li key={key} className="row">
            <span className="grow">
              <span className="name">{name}</span>
              <span className="soft">{t`No lease here`}</span>
            </span>
            {canWrite && (
              <span className="row-actions">
                <Link
                  className="text-button"
                  to={newListingPath(propertyId, unitId)}
                >{t`Find a tenant`}</Link>
                <Link
                  className="text-button"
                  to={newLeasePath(propertyId, unitId)}
                  state={backToRent(cluster.id)}
                >{t`Add the lease`}</Link>
              </span>
            )}
          </li>
        ))}
      </ul>
      <Earlier clusterId={cluster.id} today={today} current={leases} />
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
      {properties && properties.length > 0 && <Received clusterId={cluster.id} properties={properties} />}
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
  today: string;
  canWrite: boolean;
  onFinish: (finished: Finished) => void;
}

function LeaseRow({ lease, today, canWrite, onFinish }: LeaseRowProps) {
  const isOpen = toCents(lease.balance) > 0;
  return (
    <li className="row">
      {lease.isLate && <LitWindow />}
      <span className="grow">
        <Link to={`/leases/${lease.id}`} state={backToRent(lease.clusterId)} className="name">
          {namesOf(lease.tenants)}
        </Link>
        <span className="soft">
          {placeWords(lease.place)}
          {hasLeft(lease, today) && t`, moved out`}
          {leavingWords(lease, today)}
        </span>
      </span>
      <span className={lease.isLate ? 'late' : 'soft'}>{standingWords(lease, today)}</span>
      {canWrite && isOpen && (
        <span className="row-actions">
          <PaidButton
            leaseId={lease.id}
            amount={lease.balance}
            today={today}
            about={namesOf(lease.tenants)}
            onFinish={onFinish}
          />
          {lease.isLate && lease.movedOutOn === null && <RemindAboutLease lease={lease} today={today} />}
        </span>
      )}
    </li>
  );
}

function Bank({ clusterId, today, canWrite }: { clusterId: string; today: string; canWrite: boolean }) {
  const { data } = useRead('list_bank_lines', { clusterId, today });
  if (!data || (!canWrite && data.open === 0)) return null;
  const known = data.lines.filter(({ suggestion }) => suggestion?.isSure).length;
  const to = `/rent/bank?${new URLSearchParams({ cluster: clusterId })}`;
  return (
    <Section title={t`From your bank`}>
      {data.open === 0 ? (
        <>
          <p>{t`Give ypuf a statement from your bank. It finds who paid, which bills you paid, and what’s new, and you say yes.`}</p>
          <p className="after">
            <Link to={to} state={backToRent(clusterId)} className="button quiet">{t`Add a statement`}</Link>
          </p>
        </>
      ) : (
        <div className="row">
          <LitWindow />
          <span className="grow">
            <span className="name">{tx`${plural(data.open, 'line')} to look at`}</span>
            {known > 0 && (
              <span className="soft">{tx`ypuf already knows ${known === data.open ? t`all of them` : known}`}</span>
            )}
          </span>
          <Link to={to} state={backToRent(clusterId)} className="do">{t`Go through them`}</Link>
        </div>
      )}
    </Section>
  );
}

function Received({ clusterId, properties }: { clusterId: string; properties: Property[] }) {
  const [params] = useSearchParams();
  const year = Number(params.get('year')) || new Date().getFullYear();
  const { data, error } = useRead('summarize_rent', { clusterId, year });
  const received = new Map(data?.properties.map((one) => [one.propertyId, one.received]));
  const paying = properties.filter(({ id }) => received.has(id));
  return (
    <Section title={t`Received`} action={<YearSteps year={year} />}>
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
    </Section>
  );
}
