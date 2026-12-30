import { toCents } from '../shared/money.ts';
import type { LeaseDetail } from '../shared/records.ts';
import { roomsAt } from './answers.ts';

export type FirstDrawer = 'papers' | 'lease' | 'rooms';

interface About {
  /** The paper of a lease that somebody just added didn't go through, and only the drawer says so. */
  hasPaperProblem: boolean;
  /** They came to change the rent. */
  isAboutRent: boolean;
}

type Told = Pick<LeaseDetail, 'movedOutOn' | 'depositSettledOn' | 'deposit' | 'deadlines' | 'condition'>;

/** They're out, and nobody took photos yet. */
export const isTimeForLastPhotos = (
  { movedOutOn, depositSettledOn, condition }: Omit<Told, 'deposit' | 'deadlines'>,
  today: string,
): boolean =>
  movedOutOn !== null && movedOutOn <= today && depositSettledOn === null && roomsAt(condition, 'out') === 0;

/** Only one drawer is open at a time, so this is the one that can't wait. */
export function firstDrawer(
  lease: Told,
  { hasPaperProblem, isAboutRent }: About,
  today: string,
): FirstDrawer | null {
  if (hasPaperProblem) return 'papers';
  if (isAboutRent) return 'lease';
  // Whatever they broke has to be in a photo before it comes out of the deposit.
  if (isTimeForLastPhotos(lease, today)) return 'rooms';
  const { movedOutOn, depositSettledOn, deposit, deadlines } = lease;
  const isEnding = deadlines.some(({ kind }) => kind === 'lease_end');
  const owesDeposit = movedOutOn !== null && depositSettledOn === null && toCents(deposit) > 0;
  return isEnding || owesDeposit ? 'lease' : null;
}
