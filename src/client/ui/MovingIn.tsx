import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';
import { dayName, deadline, isLate } from '../../shared/format.ts';
import { bookletPath, LEAD_BOOKLET } from '../../shared/lead.ts';
import { dollars } from '../../shared/money.ts';
import type { MoveInStep, MoveInWhat } from '../../shared/move-in.ts';
import type { LeaseDetail } from '../../shared/records.ts';
import { plural, say, t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import { useAction } from '../data.ts';
import { Problem } from './Field.tsx';
import { Keys } from './Keys.tsx';
import { Section } from './Section.tsx';
import './moving-in.css';

interface MovingInProps {
  lease: LeaseDetail;
  today: string;
  canWrite: boolean;
}

const TITLES: Record<MoveInWhat, (lease: LeaseDetail) => string> = {
  booklet: () => t`Lead paint booklet handed over`,
  lease: () => t`Lease signed`,
  deposit: ({ deposit }) => t`${dollars(deposit)} deposit received`,
  rent: () => t`First rent received`,
  locks: () => t`Locks changed`,
  alarms: () => t`Every smoke alarm tested`,
  walk: () => t`Walk-through signed`,
  keys: () => t`Keys handed over`,
};

/** What the owner does for new tenants. The tenants never see it. */
export function MovingIn({ lease, today, canWrite }: MovingInProps) {
  const { moveIn } = lease;
  const [isOpen, setOpen] = useState(false);
  if (moveIn.length === 0) return null;
  const left = moveIn.filter(({ isDone }) => !isDone).length;
  const isShown = left > 0 || isOpen;
  return (
    <Section
      title={t`Moving in`}
      className="moving-in"
      action={<span className="soft">{left > 0 ? t`${plural(left, 'thing')} left` : t`All done`}</span>}
    >
      {isShown ? (
        <ul className="rows">
          {moveIn.map((step) => (
            <Step key={step.what} step={step} lease={lease} today={today} canWrite={canWrite} />
          ))}
        </ul>
      ) : (
        <button type="button" className="text-button" onClick={() => setOpen(true)}>
          {t`Show the list`}
        </button>
      )}
    </Section>
  );
}

function Step({ step, lease, today, canWrite }: Omit<MovingInProps, 'lease'> & StepProps) {
  const { what, isDone, isTicked, doneOn, due } = step;
  const isByHand = canWrite && (isTicked || !isDone);
  const check = useAction((on: string | null) => op('check_move_in', { leaseId: lease.id, what, on }));
  const about = <About step={step} lease={lease} canWrite={canWrite} />;
  return (
    <li>
      <div className="row">
        <label className="move-in-step">
          <input
            type="checkbox"
            checked={isDone}
            disabled={!isByHand || check.isBusy}
            onChange={(event) => check.run(event.target.checked ? today : null)}
          />
          <span className={isDone ? 'soft' : 'name'}>{TITLES[what](lease)}</span>
        </label>
        <span className="move-in-when">
          {isDone
            ? doneOn && <span className="soft">{dayName(doneOn, today)}</span>
            : due && <span className={isLate(due, today) ? 'late' : 'soft'}>{deadline(due, today)}</span>}
        </span>
        {about}
      </div>
      <Problem error={check.error} />
    </li>
  );
}

interface StepProps {
  step: MoveInStep;
  lease: LeaseDetail;
}

/** The next thing to tap, or why it's on the list. */
function About({ step, lease, canWrite }: StepProps & { canWrite: boolean }): ReactNode {
  const { what, isDone, signingId, law } = step;
  const line = (children: ReactNode) => <span className="soft move-in-about">{children}</span>;
  if (what === 'keys') {
    return isDone && lease.keys && line(<Keys leaseId={lease.id} keys={lease.keys} canWrite={canWrite} />);
  }
  if (signingId !== null) {
    return line(
      <Link to={`/signings/${signingId}`}>{isDone ? t`See it` : t`It’s out. See who has signed`}</Link>,
    );
  }
  if (isDone) return null;
  if (what === 'booklet') {
    return line(
      <>
        {t`Before they sign, because the home may be from before 1978. It goes along by itself when you send the lease from here.`}{' '}
        <a href={bookletPath(LEAD_BOOKLET)} target="_blank" rel="noreferrer">{t`See the booklet`}</a>
      </>,
    );
  }
  if (what === 'lease') {
    const papers = `cluster=${lease.clusterId}&lease=${lease.id}`;
    return canWrite && line(<Link to={`/papers/lease?${papers}`}>{t`Write it and send it to sign`}</Link>);
  }
  if (what === 'walk') {
    const hasStarted = [...lease.condition.notes, ...lease.condition.photos].some(
      ({ moment }) => moment === 'in',
    );
    return (
      canWrite &&
      line(
        <Link to={`/leases/${lease.id}/rooms`}>
          {hasStarted ? t`Send it to them to sign` : t`Take a photo of each room`}
        </Link>,
      )
    );
  }
  if (what === 'rent') return line(t`Done by itself once the payment is under Rent.`);
  return (
    law &&
    line(
      <a href={law.url} target="_blank" rel="noreferrer">
        {say(law.cite)}
      </a>,
    )
  );
}
