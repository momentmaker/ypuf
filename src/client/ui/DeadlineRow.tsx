import { Link } from 'react-router';
import { placeWords } from '../../shared/buildings.ts';
import { deadline, isLate } from '../../shared/format.ts';
import { dollars } from '../../shared/money.ts';
import type { Lease } from '../../shared/records.ts';
import type { Deadline } from '../../shared/state-rules.ts';
import { say, t } from '../../shared/translate.ts';
import { backToRent } from '../links.ts';
import { namesOf } from '../rent.ts';
import { LitWindow } from './Icon.tsx';

const TITLES: Record<Deadline['kind'], (lease: Lease) => string> = {
  deposit: ({ deposit }) => t`Return the ${dollars(deposit)} deposit, or say what you keep`,
  rekey: () => t`Change the locks`,
  lease_end: () => t`The lease ends`,
  notice: () => t`The notice runs out`,
};

interface DeadlineRowProps {
  deadline: Deadline;
  lease: Lease;
  today: string;
  /** On the page about rent, with everybody's leases. */
  isNamed?: boolean;
}

/** What to do by when, and which law says so. */
export function DeadlineRow({ deadline: { kind, due, law }, lease, today, isNamed }: DeadlineRowProps) {
  return (
    <li className="row">
      <LitWindow />
      <span className="grow">
        <span className="name">{TITLES[kind](lease)}</span>
        <span className="soft">
          {isNamed && (
            <>
              <Link to={`/leases/${lease.id}`} state={backToRent(lease.clusterId)}>
                {namesOf(lease.tenants)}
              </Link>
              , {placeWords(lease.place)}
              {(law || kind === 'lease_end') && '. '}
            </>
          )}
          {kind === 'notice' && <Link to={`/leases/${lease.id}/proof`}>{t`Make the proof folder`}</Link>}{' '}
          {kind === 'lease_end' && (
            <Link to={`/leases/${lease.id}/rent`}>{t`What should the new rent be?`}</Link>
          )}
          {law && (
            <a href={law.url} target="_blank" rel="noreferrer">
              {say(law.cite)}
            </a>
          )}
        </span>
      </span>
      <span className={isLate(due, today) ? 'late' : 'soft'}>{deadline(due, today)}</span>
    </li>
  );
}
