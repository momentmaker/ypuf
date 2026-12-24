import type { BillNeed, Home, HomeProperty, Need, PageNeed, ReceiptNeed } from '../../shared/home.ts';
import { dollars } from '../../shared/money.ts';
import { capitalize, dayName, dayOf, deadline, listOf, plural, wholeAmount } from '../format.ts';

type Mailbox = Home['mailbox'];

const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

export function count(value: number): string {
  return NUMBERS[value] ?? String(value);
}

export interface NeedWords {
  what: string;
  amount: string | null;
  when: string;
}

export function needWords(need: Need, today: string): NeedWords {
  switch (need.kind) {
    case 'bill':
      return {
        what: need.title,
        amount: need.amount === null ? 'Amount not in yet' : dollars(need.amount),
        when: deadline(need.due, today),
      };
    case 'receipt':
      return {
        what: `Receipt for “${need.title}”`,
        amount: dollars(need.amount),
        when: `spent ${dayName(need.spentOn, today)}`,
      };
    case 'request':
      return {
        what: `${need.agent} asks: ${need.title.charAt(0).toLowerCase()}${need.title.slice(1)}`,
        amount: null,
        when: `answer ${deadline(dayOf(need.due), today)}`,
      };
    case 'protest':
      return {
        what: need.title,
        amount: need.amount === null ? null : `About ${wholeAmount(need.amount)} a year`,
        when: pageNeedTime(need, today),
      };
    case 'hearing':
      return { what: need.title, amount: null, when: need.due === null ? '' : dayName(need.due, today) };
    default:
      return {
        what: need.title,
        amount: need.amount === null ? null : dollars(need.amount),
        when: pageNeedTime(need, today),
      };
  }
}

function pageNeedTime({ due, since }: PageNeed, today: string): string {
  if (due !== null) return deadline(due, today);
  return since === null ? '' : `since ${dayName(since, today)}`;
}

interface NeedPage {
  /** What the need is called in a sentence that sums up the street. */
  noun: string;
  action: string;
  path: (recordId: string) => string;
}

/** Where the owner handles each need that has a page of its own. */
export const NEED_PAGES: Record<PageNeed['kind'], NeedPage> = {
  rent: { noun: 'late payment', action: 'See the rent', path: (id) => `/leases/${id}` },
  deadline: { noun: 'deadline', action: 'Handle it', path: (id) => `/leases/${id}` },
  message: { noun: 'message to send', action: 'Read it', path: (id) => `/leases/${id}#messages` },
  repair: { noun: 'repair', action: 'Look at it', path: (id) => `/repairs/${id}` },
  protest: { noun: 'tax protest', action: 'See the case', path: (id) => `/taxes/${id}` },
  hearing: { noun: 'tax hearing', action: 'See the case', path: (id) => `/taxes/${id}` },
};

export function finishedWords(need: BillNeed | ReceiptNeed): string {
  return { bill: 'Paid', receipt: 'Receipt added' }[need.kind];
}

const isHouse = (home: HomeProperty) => home.kind !== 'land' && home.kind !== 'commercial';

export function isMailEmpty(mailbox: Mailbox): boolean {
  return mailLines(mailbox).length === 0;
}

export function headline(homes: HomeProperty[], mailbox: Mailbox): string {
  const needy = homes.filter((home) => home.needs.length > 0).length;
  if (needy > 0) {
    const [one, many] = homes.every(isHouse) ? ['house', 'houses'] : ['place', 'places'];
    return `${capitalize(count(needy))} ${needy === 1 ? `${one} needs` : `${many} need`} you`;
  }
  return isMailEmpty(mailbox) ? 'All unf*ed.' : 'You’ve got mail';
}

const withArticle = (noun: string) => `${/^[aeiou]/.test(noun) ? 'an' : 'a'} ${noun}`;

function some(total: number, noun: string): string {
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
    else groups.push(otherBills === 1 ? 'another bill' : `${count(otherBills)} other bills`);
  }
  if (receipts > 0) groups.push(some(receipts, 'missing receipt'));
  for (const [kind, { noun }] of Object.entries(NEED_PAGES)) {
    const total = needs.filter((need) => need.kind === kind).length;
    if (total > 0) groups.push(some(total, noun));
  }
  if (requests.length > 0) groups.push(`${some(requests.length, 'question')} from ${listOf(agents)}`);
  return `${capitalize(listOf(groups))}.`;
}

export function mailLines(mailbox: Mailbox): string[] {
  const { drafts, unfiledReceipts, requests, invitations, backupProblem } = mailbox;
  const agents = [...new Set(requests.map((request) => request.agent))];
  const drafted = drafts.reduce((sum, { properties, expenses }) => sum + properties + expenses, 0);
  return [
    backupProblem !== null && 'Your backup needs a look',
    drafted > 0 && `${plural(drafted, 'record')} to check`,
    unfiledReceipts > 0 && `${plural(unfiledReceipts, 'receipt')} to file`,
    requests.length > 0 && `${plural(requests.length, 'question')} from ${listOf(agents)}`,
    invitations.length > 0 && plural(invitations.length, 'invitation'),
  ].filter((line) => line !== false);
}

export function invitationLine(invitations: Mailbox['invitations']): string {
  const [first] = invitations;
  if (!first || invitations.length > 1)
    return `You have ${count(invitations.length)} invitations to share rentals.`;
  return `${first.invitedBy ?? 'Someone'} wants to share “${first.clusterName}” with you.`;
}

/** Houses don't trade places while the owner is looking at them. */
export function keepOrder(before: string[], now: string[]): string[] {
  return [...before.filter((id) => now.includes(id)), ...now.filter((id) => !before.includes(id))];
}
