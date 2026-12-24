import { dayName, dayOf, deadline, listOf, plural, wholeAmount } from './format.ts';
import type { Home, Need, PageNeed } from './home.ts';
import { dollars } from './money.ts';
import type { Bill } from './records.ts';

export interface NeedWords {
  what: string;
  amount: string | null;
  when: string;
}

/** What a bill comes to, or about how much while the real one hasn't come. */
export function billAmount({ amount, estimate }: Pick<Bill, 'amount' | 'estimate'>, unknown: string): string {
  if (amount !== null) return dollars(amount);
  return estimate === null ? unknown : `About ${wholeAmount(estimate)}`;
}

/** On the server, `timeZone` says where the person is. A browser already knows. */
export function needWords(need: Need, today: string, timeZone?: string): NeedWords {
  switch (need.kind) {
    case 'bill':
      return {
        what: need.title,
        amount: billAmount(need, 'Amount not in yet'),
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
        when: `answer ${deadline(dayOf(need.due, timeZone), today)}`,
      };
    case 'message':
      return { what: `Message: “${need.title}”`, amount: null, when: pageNeedTime(need, today) };
    case 'protest':
      return {
        what: need.title,
        amount: need.amount === null ? null : `About ${wholeAmount(need.amount)} a year`,
        when: pageNeedTime(need, today),
      };
    case 'hearing':
      return { what: need.title, amount: null, when: need.due === null ? '' : dayName(need.due, today) };
    case 'rent': {
      const { reminder } = need;
      const reminded = reminder?.lastSentAt
        ? `, reminded ${dayName(dayOf(reminder.lastSentAt, timeZone), today)}`
        : '';
      return {
        what: need.title,
        amount: need.amount === null ? null : dollars(need.amount),
        when: pageNeedTime(need, today) + reminded,
      };
    }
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

/** Where the owner handles it. A bill or a receipt is handled at its property. */
export function needPath(need: Need, propertyId: string): string {
  if (need.kind === 'request') return `/approvals/${need.id}`;
  if (need.kind === 'bill' || need.kind === 'receipt') return `/properties/${propertyId}`;
  return NEED_PAGES[need.kind].path(need.recordId);
}

/** What belongs to no property. */
export function mailLines(mailbox: Home['mailbox']): string[] {
  const { drafts, unfiledReceipts, requests, bills, invitations, backupProblem } = mailbox;
  const agents = [...new Set(requests.map((request) => request.agent))];
  const drafted = drafts.reduce((sum, { properties, expenses }) => sum + properties + expenses, 0);
  return [
    backupProblem !== null && 'Your backup needs a look',
    bills.length > 0 && `${plural(bills.length, 'bill')} to pay`,
    drafted > 0 && `${plural(drafted, 'record')} to check`,
    unfiledReceipts > 0 && `${plural(unfiledReceipts, 'receipt')} to file`,
    requests.length > 0 && `${plural(requests.length, 'question')} from ${listOf(agents)}`,
    invitations.length > 0 && plural(invitations.length, 'invitation'),
  ].filter((line) => line !== false);
}
