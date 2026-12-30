import { type ReactNode, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { placeWords } from '../../shared/buildings.ts';
import { ordinal } from '../../shared/dates.ts';
import { dayName, localDate, monthOfYear } from '../../shared/format.ts';
import { dollars, toCents } from '../../shared/money.ts';
import type { LeaseDetail } from '../../shared/records.ts';
import { plural, t } from '../../shared/translate.ts';
import { useAccount, useRole } from '../account.tsx';
import { leaseSentence, messagesAnswer, papersAnswer, roomsAnswer, roomsAt } from '../answers.ts';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { colorsOf } from '../doors.ts';
import { firstDrawer, isTimeForLastPhotos } from '../first-drawer.ts';
import { type LeaseMonth, LOOKS, monthsOf, monthToLookAt, monthWords } from '../months.ts';
import { nameOf, useHomes } from '../properties.ts';
import { householdOf, namesOf, newAddressWords, statementOf, termWords } from '../rent.ts';
import { tx } from '../rich.tsx';
import { MonthWindow, RentHouse } from '../street/RentHouse.tsx';
import '../street/open-house.css';
import '../street/rent-house.css';
import { Confirm } from '../ui/Confirm.tsx';
import { DeadlineRow } from '../ui/DeadlineRow.tsx';
import { type Drawer, Drawers } from '../ui/Drawers.tsx';
import { EntryForm } from '../ui/EntryForm.tsx';
import { Problem } from '../ui/Field.tsx';
import { FileSection } from '../ui/FileSection.tsx';
import { doorOf, Gliding } from '../ui/Gliding.tsx';
import '../ui/fold.css';
import '../ui/room-card.css';
import { Keys } from '../ui/Keys.tsx';
import { DepositForm, MoveOutForm, RenewForm } from '../ui/LeaseSteps.tsx';
import { Messages } from '../ui/Messages.tsx';
import { MovingIn } from '../ui/MovingIn.tsx';
import type { Finished } from '../ui/NeedAction.tsx';
import { mayGoToCourt, Notices } from '../ui/Notices.tsx';
import { OutToSign } from '../ui/OutToSign.tsx';
import { PaidButton } from '../ui/PaidButton.tsx';
import { RemindAboutLease } from '../ui/RemindByText.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';
import { Failed } from './Failed.tsx';

export function LeasePage() {
  const { leaseId = '' } = useParams();
  const { data: lease, error, reload } = useRead('get_lease', { leaseId, today: localDate(new Date()) });
  if (lease) return <LeaseView key={leaseId} lease={lease} />;
  return error ? <Failed error={error} onRetry={reload} /> : <Page title={t`Lease`}>{null}</Page>;
}

function LeaseView({ lease }: { lease: LeaseDetail }) {
  const today = localDate(new Date());
  const { clusterId, id: leaseId, condition, deadlines } = lease;
  const { canWrite } = useRole(clusterId);
  const { homes } = useHomes();
  const { user } = useAccount();
  const { hash, state } = useLocation();
  const [params] = useSearchParams();
  const { data: files } = useRead('list_files', { clusterId, leaseId });
  const { data: signings } = useRead('list_signings', { clusterId, leaseId });
  const home = homes?.find(({ id }) => id === lease.propertyId);
  // The list for new tenants has the locks already.
  const comingUp = deadlines.filter(({ kind }) => kind !== 'rekey' || lease.moveIn.length === 0);
  const about = {
    hasPaperProblem: Boolean((state as PapersState)?.paperProblem),
    isAboutRent: params.has('rent'),
  };
  // For somebody who may only look, there's nothing to do in any of them.
  const first = canWrite ? firstDrawer(lease, about, today) : about.isAboutRent ? 'lease' : null;
  const hasRooms = canWrite || condition.notes.length + condition.photos.length > 0;
  const { data: leases } = useRead('list_leases', { clusterId, today });
  const months = monthsOf(lease);
  const [chosen, setChosen] = useState(() => monthToLookAt(months)?.on ?? null);
  const drawers: (Drawer | false)[] = [
    {
      thing: 'receipt',
      label: t`Payments`,
      inside: <Standing lease={lease} today={today} canWrite={canWrite} />,
    },
    {
      thing: 'keys',
      label: t`The lease`,
      note: untilWords(lease, today),
      isOpenAtFirst: first === 'lease',
      inside: <TheLease lease={lease} today={today} canWrite={canWrite} sender={user.name || user.email} />,
    },
    (canWrite || lease.messages.length > 0) && {
      thing: 'phone',
      label: t`Messages`,
      note: messagesAnswer(lease.messages, today),
      inside: <Messages lease={lease} today={today} canWrite={canWrite} />,
    },
    hasRooms && {
      thing: 'photo',
      label: t`Move-in and move-out`,
      note: roomsAnswer(condition),
      isOpenAtFirst: first === 'rooms',
      inside: <Rooms lease={lease} canWrite={canWrite} />,
    },
    {
      thing: 'papers',
      label: t`Papers`,
      note: files && signings ? papersAnswer(files, signings, new Date()) : '',
      isOpenAtFirst: first === 'papers',
      takesFiles: canWrite,
      inside: (
        <>
          <OutToSign clusterId={clusterId} leaseId={leaseId} />
          <Papers lease={lease} canWrite={canWrite} />
        </>
      ),
    },
    mayGoToCourt(lease, hash) && {
      thing: 'courthouse',
      label: t`If it goes to court`,
      note: lease.notices.length > 0 ? plural(lease.notices.length, 'notice') : '',
      inside: <Notices lease={lease} today={today} canWrite={canWrite} />,
    },
  ];
  return (
    <Page
      title={namesOf(lease.tenants)}
      heading={leaseSentence(lease, today)}
      subtitle={`${namesOf(lease.tenants)}, ${placeWords(lease.place)}`}
      back={{
        to: `/properties/${lease.propertyId}`,
        label: home ? nameOf(home) : placeWords(lease.place),
      }}
      stage={
        <div className="look-in">
          {leases && (
            <Gliding id={doorOf(leaseId)}>
              <RentHouse
                months={months}
                nth={colorsOf(leases, today).get(householdOf(lease)) ?? null}
                isLate={lease.isLate}
                chosen={chosen}
                onChoose={setChosen}
              />
            </Gliding>
          )}
        </div>
      }
      beside={
        <MonthCard
          lease={lease}
          months={months}
          month={months.find(({ on }) => on === chosen) ?? null}
          today={today}
          canWrite={canWrite}
        />
      }
    >
      <div className="now">
        <MovingIn lease={lease} today={today} canWrite={canWrite} />
        {comingUp.length > 0 && (
          <Section title={t`Coming up`}>
            <ul className="rows">
              {comingUp.map((one) => (
                <DeadlineRow key={one.kind} deadline={one} lease={lease} today={today} />
              ))}
            </ul>
          </Section>
        )}
      </div>
      <Drawers drawers={drawers.filter((one) => one !== false)} />
    </Page>
  );
}

const untilWords = ({ endsOn, movedOutOn }: LeaseDetail, today: string): string => {
  if (movedOutOn !== null) return t`Moved out`;
  return endsOn === null ? t`Month to month` : t`Until ${dayName(endsOn, today)}`;
};

interface MonthCardProps extends PartProps {
  months: LeaseMonth[];
  /** Null before the first rent. */
  month: LeaseMonth | null;
  today: string;
}

/** What became of the rent of one month, and what to do about whatever is open. */
function MonthCard({ lease, months, month, today, canWrite }: MonthCardProps) {
  const [done, setDone] = useState<Finished | null>(null);
  const isOwed = canWrite && (toCents(lease.balance) > 0 || done !== null);
  if (!month && !isOwed) return null;
  const looks = (['on_time', 'paid_late', 'open', 'late'] as const).filter((look) =>
    months.some(({ state }) => state === look),
  );
  return (
    <section className="room-card month-card">
      {month && (
        <div aria-live="polite">
          <h2>{monthOfYear(month.on, today)}</h2>
          <p className="soft">{monthWords(month, today)}</p>
        </div>
      )}
      {isOwed && <Owed lease={lease} today={today} done={done} onDone={setDone} />}
      {looks.length > 1 && (
        <ul className="month-looks">
          {looks.map((look) => (
            <li key={look}>
              <svg viewBox="-3 -3 34 40" aria-hidden="true">
                <MonthWindow state={look} />
              </svg>
              {LOOKS[look]}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** What went wrong with the paper of a lease that somebody just added. */
type PapersState = { paperProblem?: string | null } | null;

interface PartProps {
  lease: LeaseDetail;
  canWrite: boolean;
}

interface OwedProps {
  lease: LeaseDetail;
  today: string;
  /** What was just noted as paid, which can still be taken back. */
  done: Finished | null;
  onDone: (done: Finished | null) => void;
}

/** What to do about rent that's open, right under the sentence that says so. */
function Owed({ lease, today, done, onDone }: OwedProps) {
  const undo = useAction(async (last: Finished) => {
    await last.undo?.();
    onDone(null);
  });
  const isOpen = toCents(lease.balance) > 0;
  return (
    <div className="owed">
      {isOpen && <PaidButton leaseId={lease.id} amount={lease.balance} today={today} onFinish={onDone} />}
      {lease.isLate && lease.movedOutOn === null && <RemindAboutLease lease={lease} today={today} />}
      {done && (
        <p role="status">
          {done.words}.{' '}
          <button
            type="button"
            className="text-button"
            disabled={undo.isBusy}
            onClick={() => undo.run(done)}
          >{t`Undo`}</button>
        </p>
      )}
      <Problem error={undo.error} />
    </div>
  );
}

/** A year of rent and payments. */
const ROWS_AT_FIRST = 24;

function Standing({ lease, today, canWrite }: PartProps & { today: string }) {
  const [open, setOpen] = useState<'payment' | 'charge' | null>(null);
  const [showsAll, setShowsAll] = useState(false);
  const all = statementOf(lease);
  const rows = showsAll ? all : all.slice(0, ROWS_AT_FIRST);
  return (
    <Section
      title={t`Rent`}
      action={
        canWrite && (
          <span className="row-actions">
            <button
              type="button"
              className="text-button"
              onClick={() => setOpen('payment')}
            >{t`Add a payment`}</button>
            <button
              type="button"
              className="text-button"
              onClick={() => setOpen('charge')}
            >{t`Add a charge`}</button>
          </span>
        )
      }
    >
      {open !== null && (
        <EntryForm key={open} lease={lease} today={today} what={open} onClose={() => setOpen(null)} />
      )}
      {rows.length > 0 && (
        <table className="sheet statement">
          <thead>
            <tr>
              <th scope="col">{t`Date`}</th>
              <th scope="col">{t`What`}</th>
              <th scope="col" className="number">{t`Owed`}</th>
              <th scope="col" className="number">{t`Paid`}</th>
              <th scope="col" className="number">{t`Balance`}</th>
              <th>
                <span className="unseen">{t`Actions`}</span>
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
                      label={t`Delete`}
                      isQuiet
                      question={t`Delete this ${what.toLowerCase()}?`}
                      yes={t`Delete it`}
                      onYes={() => op('delete_rent_entry', { entryId })}
                    >
                      {tx`${dollars(owed ?? paid ?? '0.00')} on ${dayName(on, today)} will be gone from the statement.`}
                    </Confirm>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {rows.length < all.length && (
        <button type="button" className="text-button" onClick={() => setShowsAll(true)}>
          {t`See all ${all.length}`}
        </button>
      )}
    </Section>
  );
}

function TheLease({ lease, today, canWrite, sender }: PartProps & { today: string; sender: string }) {
  const [params] = useSearchParams();
  const newRent = params.get('rent');
  const [open, setOpen] = useState<'renew' | 'leave' | 'deposit' | null>(newRent === null ? null : 'renew');
  const close = () => setOpen(null);
  const { tenants, movedOutOn, renewedById, renewsId, depositSettledOn, deductions, keys, moveIn } = lease;
  const isLiving = movedOutOn === null && renewedById === null;
  const goesTo = newAddressWords(lease);
  const owesDeposit = movedOutOn !== null && depositSettledOn === null && toCents(lease.deposit) > 0;
  const facts: [string, ReactNode][] = [
    ...tenants.map(({ name, email, phone }): [string, ReactNode] => [
      name,
      <span key={name} className="contact">
        {email && <a href={`mailto:${email}`}>{email}</a>}
        {phone && <a href={`tel:${phone.replace(/[^+\d]/g, '')}`}>{phone}</a>}
      </span>,
    ]),
    [t`Rent`, t`${dollars(lease.rent)}, due on the ${ordinal(lease.dueDay)}`],
    [t`Term`, termWords(lease, today)],
    [t`Deposit`, toCents(lease.deposit) > 0 && dollars(lease.deposit)],
    [t`Locks`, lease.rekeyedOn && t`Changed ${dayName(lease.rekeyedOn, today)}`],
    // While they move in, the list has them.
    [
      t`Keys`,
      moveIn.length === 0 && keys && <Keys key="keys" leaseId={lease.id} keys={keys} canWrite={canWrite} />,
    ],
    [t`Moved out`, movedOutOn && dayName(movedOutOn, today)],
    [
      t`New address`,
      goesTo.length > 0 && (
        <span key="address" className="contact">
          {goesTo.map((words) => (
            <span key={words}>{words}</span>
          ))}
        </span>
      ),
    ],
    [
      t`Deposit settled`,
      depositSettledOn &&
        [
          dayName(depositSettledOn, today),
          ...deductions.map(({ what, amount }) => t`kept ${dollars(amount)} for ${what}`),
        ].join(t`, `),
    ],
    [t`Before this`, renewsId && <Link to={`/leases/${renewsId}`}>{t`The earlier lease`}</Link>],
    [t`After this`, renewedById && <Link to={`/leases/${renewedById}`}>{t`The new lease`}</Link>],
    [t`Notes`, lease.notes],
  ];
  return (
    <Section
      title={t`The lease`}
      action={canWrite && <Link className="text-button" to={`/leases/${lease.id}/edit`}>{t`Edit`}</Link>}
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
      {open === 'renew' && (
        <RenewForm lease={lease} today={today} newRent={newRent ?? lease.rent} onClose={close} />
      )}
      {open === 'leave' && <MoveOutForm lease={lease} today={today} onClose={close} />}
      {open === 'deposit' && <DepositForm lease={lease} today={today} sender={sender} onClose={close} />}
      {canWrite && open === null && (
        <div className="form-actions after">
          {isLiving && (
            <>
              <button
                type="button"
                className="button quiet"
                onClick={() => setOpen('renew')}
              >{t`Renew it`}</button>
              <Link
                className="text-button"
                to={`/leases/${lease.id}/rent`}
              >{t`What should the new rent be?`}</Link>
              <Link
                className="text-button"
                to={`/papers?cluster=${lease.clusterId}&lease=${lease.id}`}
              >{t`Papers for this lease`}</Link>
              <button
                type="button"
                className="text-button"
                onClick={() => setOpen('leave')}
              >{t`They moved out`}</button>
            </>
          )}
          {owesDeposit && (
            <button
              type="button"
              className="button"
              onClick={() => setOpen('deposit')}
            >{t`Settle the deposit`}</button>
          )}
        </div>
      )}
    </Section>
  );
}

function Rooms({ lease, canWrite }: PartProps) {
  const { condition } = lease;
  const { photos } = condition;
  const [movedIn, movedOut] = [roomsAt(condition, 'in'), roomsAt(condition, 'out')];
  const isTimeForOut = canWrite && isTimeForLastPhotos(lease, localDate(new Date()));
  const to = `/leases/${lease.id}/rooms`;
  return (
    <Section title={t`Move-in and move-out`}>
      {movedIn + movedOut > 0 && (
        <p>
          {tx`${plural(movedIn, 'room')} at move-in, ${plural(movedOut, 'room')} at move-out, ${plural(photos.length, 'photo')}.`}
        </p>
      )}
      {isTimeForOut && (
        <p>{t`They’re out. Take a photo of each room before anyone cleans or fixes something. Then they can sign that this is how it was.`}</p>
      )}
      {movedIn + movedOut === 0 && !isTimeForOut && (
        <p>{t`Walk through with your phone and take a photo of each room. If something is broken when they leave, this is your proof.`}</p>
      )}
      <p className="after">
        <Link to={to} className="button quiet">
          {movedIn + movedOut === 0 || isTimeForOut ? t`Start the walk-through` : t`See the rooms`}
        </Link>
      </p>
    </Section>
  );
}

function Papers({ lease, canWrite }: PartProps) {
  const { clusterId, id: leaseId } = lease;
  const { data, error } = useRead('list_files', { clusterId, leaseId });
  const { state, pathname } = useLocation();
  const navigate = useNavigate();
  const [lost] = useState((state as PapersState)?.paperProblem);
  useEffect(() => {
    // It's only news once, and a reload would say it again.
    if (lost) navigate(pathname, { replace: true, state: null });
  }, [lost, navigate, pathname]);
  return (
    <>
      {lost && (
        <p className="problem">{t`The lease is in, but its paper isn’t complete. ${lost} Add what’s missing here.`}</p>
      )}
      <FileSection
        id="papers"
        title={t`Papers`}
        clusterId={clusterId}
        files={data}
        error={error}
        canWrite={canWrite}
        addWords={t`Add files`}
        about={() => ({ clusterId, leaseId, kind: 'document' })}
      >{t`The signed lease can go here.`}</FileSection>
    </>
  );
}
