import { dayName, dayOf, deadline, wholeAmount } from './format.ts';
import type { Need, PageNeed } from './home.ts';
import { dollars } from './money.ts';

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
