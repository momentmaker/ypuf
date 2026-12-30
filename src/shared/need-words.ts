import { placeWords, troubleWords } from './buildings.ts';
import { dayName, dayOf, deadline, listOf, wholeAmount } from './format.ts';
import type { Home, Need, OfferNeed, PageNeed } from './home.ts';
import { dollars } from './money.ts';
import type { Bill } from './records.ts';
import { isEnglish, known, plural, say, t } from './translate.ts';

export interface NeedWords {
  what: string;
  amount: string | null;
  when: string;
}

const uncapitalize = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/** What a bill comes to, or about how much while the real one hasn't come. */
export function billAmount({ amount, estimate }: Pick<Bill, 'amount' | 'estimate'>, unknown: string): string {
  if (amount !== null) return dollars(amount);
  return estimate === null ? unknown : t`About ${wholeAmount(estimate)}`;
}

/** On the server, `timeZone` says where the person is. A browser already knows. */
export function needWords(need: Need, today: string, timeZone?: string): NeedWords {
  switch (need.kind) {
    case 'bill':
      return {
        what: known(need.title),
        amount: billAmount(need, t`Amount not in yet`),
        when: deadline(need.due, today),
      };
    case 'receipt':
      return {
        what: t`Receipt for “${need.title}”`,
        amount: dollars(need.amount),
        when: t`spent ${dayName(need.spentOn, today)}`,
      };
    case 'request':
      return {
        what: t`${need.agent} asks: ${isEnglish() ? uncapitalize(need.title) : say(need.title)}`,
        amount: null,
        when: t`answer ${deadline(dayOf(need.due, timeZone), today)}`,
      };
    case 'application':
      return {
        what: say(need.title),
        amount: null,
        when: need.due === null ? '' : t`answer ${deadline(need.due, today)}`,
      };
    case 'message':
      return { what: t`Message: “${need.title}”`, amount: null, when: pageNeedTime(need, today) };
    case 'protest':
      return {
        what: say(need.title),
        amount: need.amount === null ? null : t`About ${wholeAmount(need.amount)} a year`,
        when: pageNeedTime(need, today),
      };
    case 'offer':
      return { what: offerWords(need), amount: null, when: '' };
    case 'equipment':
      return { what: placeWords(need.title), amount: null, when: pageNeedTime(need, today) };
    case 'repair':
      return { what: troubleWords(need.title), amount: null, when: pageNeedTime(need, today) };
    case 'hearing':
      return { what: say(need.title), amount: null, when: need.due === null ? '' : dayName(need.due, today) };
    case 'rent': {
      const { reminder } = need;
      const reminded = reminder?.lastSentAt
        ? t`, reminded ${dayName(dayOf(reminder.lastSentAt, timeZone), today)}`
        : '';
      return {
        what: say(need.title),
        amount: need.amount === null ? null : dollars(need.amount),
        when: pageNeedTime(need, today) + reminded,
      };
    }
    default:
      return {
        what: say(need.title),
        amount: need.amount === null ? null : dollars(need.amount),
        when: pageNeedTime(need, today),
      };
  }
}

function offerWords({ title, offer }: OfferNeed): string {
  if (offer.kind === 'bill') return t`ypuf could write down ${known(title)}`;
  if (offer.kind === 'store') return t`ypuf could file receipts from ${title}`;
  return t`ypuf could write to late tenants`;
}

function pageNeedTime({ due, since }: PageNeed, today: string): string {
  if (due !== null) return deadline(due, today);
  return since === null ? '' : t`since ${dayName(since, today)}`;
}

interface NeedPage {
  action: string;
  path: (recordId: string) => string;
}

/** Where the owner handles each need that has a page of its own. */
export const NEED_PAGES: Record<PageNeed['kind'], NeedPage> = {
  rent: { action: t`See the rent`, path: (id) => `/leases/${id}` },
  deadline: { action: t`Handle it`, path: (id) => `/leases/${id}` },
  message: { action: t`Read it`, path: (id) => `/leases/${id}#messages` },
  repair: { action: t`Look at it`, path: (id) => `/repairs/${id}` },
  signing: { action: t`Open it`, path: (id) => `/signings/${id}` },
  application: { action: t`Read it`, path: (id) => `/applications/${id}` },
  equipment: { action: t`Look at it`, path: (id) => `/properties/${id}#book` },
  protest: { action: t`See the case`, path: (id) => `/taxes/${id}` },
  hearing: { action: t`See the case`, path: (id) => `/taxes/${id}` },
};

/** Where the owner handles it. A bill or a receipt is handled at its property. */
export function needPath(need: Need & { waitsUntil?: string | null }, propertyId: string): string {
  if (need.kind === 'request') return `/approvals/${need.id}`;
  if (need.kind === 'offer') return '/by-itself';
  if (need.kind === 'bill') return `/properties/${propertyId}#bills`;
  // One that needs the owner now is in the card beside the house, which has to know which one to open.
  if (need.kind === 'receipt') {
    return `/properties/${propertyId}#${need.waitsUntil ? 'receipts' : `need-${need.id}`}`;
  }
  return NEED_PAGES[need.kind].path(need.recordId);
}

/** What belongs to no property. */
export function mailLines(mailbox: Home['mailbox']): string[] {
  const { drafts, unfiledReceipts, requests, bills, invitations, backupProblem } = mailbox;
  const agents = [...new Set(requests.map((request) => request.agent))];
  const drafted = drafts.reduce((sum, { properties, expenses }) => sum + properties + expenses, 0);
  return [
    backupProblem !== null && t`Your backup needs a look`,
    bills.length > 0 && t`${plural(bills.length, 'bill')} to pay`,
    drafted > 0 && t`${plural(drafted, 'record')} to check`,
    unfiledReceipts > 0 && t`${plural(unfiledReceipts, 'receipt')} to file`,
    requests.length > 0 && t`${plural(requests.length, 'question')} from ${listOf(agents)}`,
    invitations.length > 0 && plural(invitations.length, 'invitation'),
  ].filter((line) => line !== false);
}
