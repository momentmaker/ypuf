import { dayName, dayOf, listOf, localDate } from '../shared/format.ts';
import { hasEveryone, isTurnOf, type Signing } from '../shared/signing.ts';
import { t } from '../shared/translate.ts';

export const isExpired = ({ status, expiresAt, signers }: Signing, now: Date): boolean =>
  status === 'out' && expiresAt <= now.toISOString() && !hasEveryone(signers);

export const isOut = (one: Signing, now: Date): boolean => one.status === 'out' && !isExpired(one, now);

/** The owner signs in ypuf, without an email. */
export const isMyTurn = ({ signers }: Signing): boolean =>
  signers.some((one) => one.role === 'Landlord' && one.email === null && isTurnOf(one, signers));

/** Where it stands, in one line. */
export function signingWords(signing: Signing, now: Date): string {
  const { status, signers, doneAt } = signing;
  const today = localDate(now);
  if (status === 'done') return t`Signed by everyone ${dayName(dayOf(doneAt ?? now.toISOString()), today)}`;
  if (status === 'taken_back') return t`Taken back`;
  if (status === 'declined') {
    const who = signers.find(({ declinedAt }) => declinedAt !== null)?.name ?? '';
    return t`${who} said no`;
  }
  if (isExpired(signing, now)) return t`It ran out before everyone signed`;
  if (hasEveryone(signers)) return t`Everyone has signed. The PDF is on its way`;
  if (isMyTurn(signing)) return t`Your turn to sign`;
  const waiting = signers.filter((signer) => isTurnOf(signer, signers));
  return t`Waiting for ${listOf(waiting.map(({ name }) => name))}`;
}
