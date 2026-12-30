import { Link } from 'react-router';
import { wholeAmount } from '../../shared/format.ts';
import { t } from '../../shared/translate.ts';
import type { FrontDoor } from '../doors.ts';
import { backTo } from '../links.ts';
import { doorOf, Gliding } from '../ui/Gliding.tsx';
import './door-row.css';
import { Front } from './scenes.tsx';

/** More than this, and nobody can tell them apart. The page of the rent has all of them. */
const MOST = 7;

interface DoorRowProps {
  doors: FrontDoor[];
  /** Where all of them are. */
  more: string;
  /** The page they stand on, for the way back. */
  from: string;
}

/** The tenants' front doors, side by side on the horizon. The porch light is on where rent is late. */
export function DoorRow({ doors, more, from }: DoorRowProps) {
  const back = backTo(from, t`Money`);
  const hidden = doors.length - MOST;
  return (
    <ul className="door-row">
      {doors.slice(0, hidden > 0 ? MOST - 1 : MOST).map(({ leaseId, name, state, amount, nth }) => (
        <li key={leaseId} className={state === 'late' ? 'is-late' : ''}>
          <Link to={`/leases/${leaseId}`} state={back}>
            <Gliding id={doorOf(leaseId)}>
              <svg viewBox="0 -84 50 84" aria-hidden="true">
                <Front nth={nth} isLit={state === 'late'} />
              </svg>
            </Gliding>
            <span className="door-words">
              <span className="door-name">{name}</span>
              <span className="door-owes">{state === 'paid' ? t`Paid` : wholeAmount(amount)}</span>
            </span>
          </Link>
        </li>
      ))}
      {hidden > 0 && (
        <li>
          <Link to={more} className="door-more">
            {t`${hidden + 1} more`}
          </Link>
        </li>
      )}
    </ul>
  );
}
