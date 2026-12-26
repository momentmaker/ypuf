import { count } from '../../shared/format.ts';
import type { BillNeed, Home, ReceiptNeed } from '../../shared/home.ts';
import { mailLines } from '../../shared/need-words.ts';
import { t } from '../../shared/translate.ts';

type Mailbox = Home['mailbox'];

export function finishedWords(need: BillNeed | ReceiptNeed): string {
  return { bill: t`Paid`, receipt: t`Receipt added` }[need.kind];
}

export function isMailEmpty(mailbox: Mailbox): boolean {
  return mailLines(mailbox).length === 0;
}

export function invitationLine(invitations: Mailbox['invitations']): string {
  const [first] = invitations;
  if (!first || invitations.length > 1)
    return t`You have ${count(invitations.length)} invitations to share rentals.`;
  return t`${first.invitedBy ?? t`Someone`} wants to share “${first.clusterName}” with you.`;
}

/** Houses don't trade places while the owner is looking at them. */
export function keepOrder(before: string[], now: string[]): string[] {
  return [...before.filter((id) => now.includes(id)), ...now.filter((id) => !before.includes(id))];
}
