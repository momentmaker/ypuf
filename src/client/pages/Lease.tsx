import { type ReactNode, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ordinal } from '../../shared/dates.ts';
import { dayName, localDate, plural } from '../../shared/format.ts';
import { dollars, toCents } from '../../shared/money.ts';
import type { FileRecord, LeaseDetail } from '../../shared/records.ts';
import { useAccount, useRole } from '../account.tsx';
import { op, upload } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { houseOf, useHomes } from '../properties.ts';
import { namesOf, standingWords, statementOf, termWords } from '../rent.ts';
import { Confirm } from '../ui/Confirm.tsx';
import { DeadlineRow } from '../ui/DeadlineRow.tsx';
import { EntryForm } from '../ui/EntryForm.tsx';
import { Problem } from '../ui/Field.tsx';
import { FilePicker } from '../ui/FilePicker.tsx';
import { FileThumb, fileUrl } from '../ui/FileThumb.tsx';
import { DepositForm, MoveOutForm, RenewForm } from '../ui/LeaseSteps.tsx';
import { Messages } from '../ui/Messages.tsx';
import type { Finished } from '../ui/NeedAction.tsx';
import { PaidButton } from '../ui/PaidButton.tsx';
import { RemindAboutLease } from '../ui/RemindByText.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';
import { Failed } from './Failed.tsx';

export function LeasePage() {
  const { leaseId = '' } = useParams();
  const { data: lease, error, reload } = useRead('get_lease', { leaseId, today: localDate(new Date()) });
  if (lease) return <LeaseView key={leaseId} lease={lease} />;
  return error ? <Failed error={error} onRetry={reload} /> : <Page title="Lease">{null}</Page>;
}

function LeaseView({ lease }: { lease: LeaseDetail }) {
  const today = localDate(new Date());
  const { canWrite } = useRole(lease.clusterId);
  const { homes } = useHomes();
  const { user } = useAccount();
  const home = homes?.find(({ id }) => id === lease.propertyId);
  useEffect(() => {
    const target = window.location.hash.slice(1);
    if (target) document.getElementById(target)?.scrollIntoView();
  }, []);
  return (
    <Page
      title={namesOf(lease.tenants)}
      subtitle={lease.place}
      back={{ to: '/rent', label: 'Rent' }}
      {...(home ? { house: houseOf(home) } : {})}
      isAwake={lease.isLate || lease.deadlines.length > 0}
    >
      <div className="columns">
        <div>
          <Standing lease={lease} today={today} canWrite={canWrite} />
        </div>
        <div>
          {lease.deadlines.length > 0 && (
            <Section title="Coming up">
              <ul className="rows">
                {lease.deadlines.map((one) => (
                  <DeadlineRow key={one.kind} deadline={one} lease={lease} today={today} />
                ))}
              </ul>
            </Section>
          )}
          <TheLease lease={lease} today={today} canWrite={canWrite} sender={user.name || user.email} />
        </div>
      </div>
      <Messages lease={lease} today={today} canWrite={canWrite} />
      <Rooms lease={lease} canWrite={canWrite} />
      <Papers lease={lease} canWrite={canWrite} />
    </Page>
  );
}

interface PartProps {
  lease: LeaseDetail;
  canWrite: boolean;
}

function Standing({ lease, today, canWrite }: PartProps & { today: string }) {
  const [open, setOpen] = useState<'payment' | 'charge' | null>(null);
  const [done, setDone] = useState<Finished | null>(null);
  const undo = useAction(async (last: Finished) => {
    await last.undo();
    setDone(null);
  });
  const rows = statementOf(lease);
  const isOpen = toCents(lease.balance) > 0;
  return (
    <Section
      title="Rent"
      action={
        canWrite && (
          <span className="row-actions">
            <button type="button" className="text-button" onClick={() => setOpen('payment')}>
              Add a payment
            </button>
            <button type="button" className="text-button" onClick={() => setOpen('charge')}>
              Add a charge
            </button>
          </span>
        )
      }
    >
      <div className="standing">
        <p className={lease.isLate ? 'late' : ''}>{standingWords(lease, today)}.</p>
        {canWrite && isOpen && (
          <PaidButton leaseId={lease.id} amount={lease.balance} today={today} onFinish={setDone} />
        )}
        {canWrite && lease.isLate && lease.movedOutOn === null && (
          <RemindAboutLease lease={lease} today={today} />
        )}
        {done && (
          <p role="status">
            {done.words}.{' '}
            <button
              type="button"
              className="text-button"
              disabled={undo.isBusy}
              onClick={() => undo.run(done)}
            >
              Undo
            </button>
          </p>
        )}
      </div>
      <Problem error={undo.error} />
      {open !== null && (
        <EntryForm key={open} lease={lease} today={today} what={open} onClose={() => setOpen(null)} />
      )}
      {rows.length > 0 && (
        <table className="sheet statement">
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">What</th>
              <th scope="col" className="number">
                Owed
              </th>
              <th scope="col" className="number">
                Paid
              </th>
              <th scope="col" className="number">
                Balance
              </th>
              <th>
                <span className="unseen">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ key, on, what, note, owed, paid, balance, entryId }) => (
              <tr key={key}>
                <td className="date">{dayName(on, today)}</td>
                <td className="what">
                  {what}
                  {note && <span className="soft">{note}</span>}
                </td>
                <td className="number">{owed && dollars(owed)}</td>
                <td className="number">{paid && dollars(paid)}</td>
                <td className="number soft">{dollars(balance)}</td>
                <td className="row-action">
                  {canWrite && entryId !== null && (
                    <Confirm
                      label="Delete"
                      isQuiet
                      question={`Delete this ${what.toLowerCase()}?`}
                      yes="Delete it"
                      onYes={() => op('delete_rent_entry', { entryId })}
                    >
                      {dollars(owed ?? paid ?? '0.00')} on {dayName(on, today)} will be gone from the
                      statement.
                    </Confirm>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Section>
  );
}

function TheLease({ lease, today, canWrite, sender }: PartProps & { today: string; sender: string }) {
  const [open, setOpen] = useState<'renew' | 'leave' | 'deposit' | null>(null);
  const close = () => setOpen(null);
  const { tenants, movedOutOn, renewedById, renewsId, depositSettledOn, deductions } = lease;
  const isLiving = movedOutOn === null && renewedById === null;
  const owesDeposit = movedOutOn !== null && depositSettledOn === null && toCents(lease.deposit) > 0;
  const facts: [string, ReactNode][] = [
    ...tenants.map(({ name, email, phone }): [string, ReactNode] => [
      name,
      <span key={name} className="contact">
        {email && <a href={`mailto:${email}`}>{email}</a>}
        {phone && <a href={`tel:${phone.replace(/[^+\d]/g, '')}`}>{phone}</a>}
      </span>,
    ]),
    ['Rent', `${dollars(lease.rent)}, due on the ${ordinal(lease.dueDay)}`],
    ['Term', termWords(lease, today)],
    ['Deposit', toCents(lease.deposit) > 0 && dollars(lease.deposit)],
    ['Locks', lease.rekeyedOn && `Changed ${dayName(lease.rekeyedOn, today)}`],
    ['Moved out', movedOutOn && dayName(movedOutOn, today)],
    ['New address', lease.forwardingAddress],
    [
      'Deposit settled',
      depositSettledOn &&
        [
          dayName(depositSettledOn, today),
          ...deductions.map(({ what, amount }) => `kept ${dollars(amount)} for ${what}`),
        ].join(', '),
    ],
    ['Before this', renewsId && <Link to={`/leases/${renewsId}`}>The earlier lease</Link>],
    ['After this', renewedById && <Link to={`/leases/${renewedById}`}>The new lease</Link>],
    ['Notes', lease.notes],
  ];
  return (
    <Section
      title="The lease"
      action={
        canWrite && (
          <Link className="text-button" to={`/leases/${lease.id}/edit`}>
            Edit
          </Link>
        )
      }
    >
      <dl className="facts">
        {facts
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
      {open === 'renew' && <RenewForm lease={lease} today={today} onClose={close} />}
      {open === 'leave' && <MoveOutForm lease={lease} today={today} onClose={close} />}
      {open === 'deposit' && <DepositForm lease={lease} today={today} sender={sender} onClose={close} />}
      {canWrite && open === null && (
        <div className="form-actions after">
          {isLiving && (
            <>
              <button type="button" className="button quiet" onClick={() => setOpen('renew')}>
                Renew it
              </button>
              <button type="button" className="text-button" onClick={() => setOpen('leave')}>
                They moved out
              </button>
            </>
          )}
          {owesDeposit && (
            <button type="button" className="button" onClick={() => setOpen('deposit')}>
              Settle the deposit
            </button>
          )}
        </div>
      )}
    </Section>
  );
}

function Rooms({ lease, canWrite }: PartProps) {
  const { notes, photos } = lease.condition;
  const roomsAt = (moment: 'in' | 'out') =>
    new Set([...notes, ...photos].filter((one) => one.moment === moment).map(({ room }) => room)).size;
  const [movedIn, movedOut] = [roomsAt('in'), roomsAt('out')];
  const to = `/leases/${lease.id}/rooms`;
  if (!canWrite && movedIn + movedOut === 0) return null;
  return (
    <Section title="Move-in and move-out">
      {movedIn + movedOut === 0 ? (
        <p>
          Walk through with your phone and take a photo of each room. If something is broken when they leave,
          this is your proof.
        </p>
      ) : (
        <p>
          {plural(movedIn, 'room')} at move-in, {plural(movedOut, 'room')} at move-out,{' '}
          {plural(photos.length, 'photo')}.
        </p>
      )}
      <p className="after">
        <Link to={to} className="button quiet">
          {movedIn + movedOut === 0 ? 'Start the walk-through' : 'See the rooms'}
        </Link>
      </p>
    </Section>
  );
}

function Papers({ lease, canWrite }: PartProps) {
  const { clusterId, id: leaseId } = lease;
  const { data, error } = useRead('list_files', { clusterId, leaseId });
  const add = useAction((files: File[]) =>
    Promise.all(files.map((file) => upload(file, { clusterId, leaseId, kind: 'document' }))),
  );
  return (
    <Section
      title="Papers"
      action={
        canWrite && (
          <FilePicker className="text-button" isBusy={add.isBusy} isMultiple onPick={add.run}>
            Add files
          </FilePicker>
        )
      }
    >
      <Problem error={add.error ?? error} />
      {data?.length === 0 && <p className="nothing">The signed lease can go here.</p>}
      <ul className="gallery">
        {data?.map((file: FileRecord) => (
          <li key={file.id}>
            <a href={fileUrl(file.id)} target="_blank" rel="noreferrer">
              <FileThumb file={file} />
              <span>{file.name}</span>
            </a>
          </li>
        ))}
      </ul>
    </Section>
  );
}
