import { capitalize, listOf } from '../../shared/format.ts';
import type { BillNeed, Home, HomeProperty, ReceiptNeed } from '../../shared/home.ts';
import { mailLines, NEED_PAGES } from '../../shared/need-words.ts';
import { isEnglish, plural, t } from '../../shared/translate.ts';

type Mailbox = Home['mailbox'];

const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

export function count(value: number): string {
  return (isEnglish() && NUMBERS[value]) || String(value);
}

export function finishedWords(need: BillNeed | ReceiptNeed): string {
  return { bill: t`Paid`, receipt: t`Receipt added` }[need.kind];
}

const isHouse = (home: HomeProperty) => home.kind !== 'land' && home.kind !== 'commercial';

export function isMailEmpty(mailbox: Mailbox): boolean {
  return mailLines(mailbox).length === 0;
}

export function headline(homes: HomeProperty[], mailbox: Mailbox): string {
  const needy = homes.filter((home) => home.needs.length > 0).length;
  if (needy > 0) {
    const many = capitalize(count(needy));
    if (homes.every(isHouse)) return needy === 1 ? t`One house needs you` : t`${many} houses need you`;
    return needy === 1 ? t`One place needs you` : t`${many} places need you`;
  }
  return isMailEmpty(mailbox) ? t`All unf*ed.` : t`You’ve got mail`;
}

const withArticle = (noun: string) => `${/^[aeiou]/.test(noun) ? 'an' : 'a'} ${noun}`;

function some(total: number, noun: string): string {
  if (!isEnglish()) return plural(total, noun);
  return total === 1 ? withArticle(noun) : `${count(total)} ${noun}s`;
}

export function needSummary(homes: HomeProperty[]): string {
  const needs = homes.flatMap((home) => home.needs);
  const bills = needs.filter((need) => need.kind === 'bill');
  const taxes = bills.filter((bill) => bill.category === 'taxes').length;
  const insurance = bills.filter((bill) => bill.category === 'insurance').length;
  const otherBills = bills.length - taxes - insurance;
  const receipts = needs.filter((need) => need.kind === 'receipt').length;
  const requests = needs.filter((need) => need.kind === 'request');
  const agents = [...new Set(requests.map((request) => request.agent))];

  const groups: string[] = [];
  if (taxes > 0) groups.push(some(taxes, 'tax bill'));
  if (insurance > 0) groups.push(some(insurance, 'insurance bill'));
  if (otherBills > 0) {
    const isOnlyKind = otherBills === bills.length;
    if (isOnlyKind) groups.push(some(otherBills, 'bill'));
    else groups.push(otherBills === 1 ? t`another bill` : t`${count(otherBills)} other bills`);
  }
  if (receipts > 0) groups.push(some(receipts, 'missing receipt'));
  for (const [kind, { noun }] of Object.entries(NEED_PAGES)) {
    const total = needs.filter((need) => need.kind === kind).length;
    if (total > 0) groups.push(some(total, noun));
  }
  if (requests.length > 0) groups.push(t`${some(requests.length, 'question')} from ${listOf(agents)}`);
  return t`${capitalize(listOf(groups))}.`;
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
