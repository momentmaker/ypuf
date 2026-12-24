import { IRS_PAGES, type IrsPage } from './irs.ts';
import type { OwnerKind, PropertyKind } from './records.ts';

/** The codes for line 1b. Royalties (6) and renting to your own business (7) aren't kinds of place. */
export const TYPE_CODES: Record<PropertyKind, { code: string; label: string }> = {
  single_family: { code: '1', label: 'Single family residence' },
  multi_family: { code: '2', label: 'Multi-family residence' },
  short_term: { code: '3', label: 'Vacation/short-term rental' },
  commercial: { code: '4', label: 'Commercial' },
  land: { code: '5', label: 'Land' },
  other: { code: '8', label: 'Other' },
};

export interface OwnerShare {
  name: string;
  kind: OwnerKind;
  percent: number;
}

export interface Filing {
  /** 'ask' when it depends on something ypuf doesn't know. */
  form: 'schedule_e' | 'form_8825' | 'ask';
  /** Null when this sheet simply goes on the owner's own Schedule E. */
  words: string | null;
  page: IrsPage;
}

const andList = (items: string[]) =>
  items.length < 3 ? items.join(' and ') : `${items.slice(0, -1).join(', ')}, and ${items.at(-1)}`;

/** Which form a property goes on, from who owns it. */
export function filingFor(owners: OwnerShare[]): Filing {
  const named = (kind: OwnerKind) => owners.filter((owner) => owner.kind === kind).map(({ name }) => name);
  const partnerships = named('partnership');
  const corporations = named('corporation');
  const llcs = named('llc');
  if (partnerships.length > 0) {
    return {
      form: 'form_8825',
      page: IRS_PAGES.form8825,
      words: `${andList(partnerships)} files Form 8825 with its own tax return, not Schedule E. The costs are the same, but the line numbers aren’t.`,
    };
  }
  if (corporations.length > 0) {
    return {
      form: 'ask',
      page: IRS_PAGES.form8825,
      words: `${andList(corporations)} files its own tax return, not Schedule E. An S corporation uses Form 8825. Ask your tax preparer about any other.`,
    };
  }
  if (llcs.length > 0) {
    return {
      form: 'ask',
      page: IRS_PAGES.form8825,
      words: `If ${andList(llcs)} has just one member, that person usually puts this on their own Schedule E. An LLC with more members files Form 8825 instead.`,
    };
  }
  if (owners.length > 1) {
    return {
      form: 'schedule_e',
      page: IRS_PAGES.scheduleE,
      words: `Each owner reports only their part: ${andList(owners.map(({ name, percent }) => `${name} ${percent}%`))}. This sheet shows the whole property.`,
    };
  }
  if (owners.some(({ kind }) => kind === 'trust')) {
    return {
      form: 'schedule_e',
      page: IRS_PAGES.scheduleE,
      words: 'A trust uses Schedule E too, with its own tax return or that of the person behind it.',
    };
  }
  return {
    form: 'schedule_e',
    page: IRS_PAGES.scheduleE,
    words:
      owners.length > 0
        ? null
        : 'ypuf doesn’t know who owns this yet. A partnership, or an LLC with several members, files Form 8825 instead.',
  };
}

const FEW_DAYS_RENTED = 15;
const DAYS_AS_A_HOME = 14;

/** What the owner's own stays change, for line 2. Null when they never stayed. */
export function personalUseWords(rented: number | null, personal: number | null): string | null {
  if (!personal) return null;
  const days = rented ?? 0;
  const isHome = personal > Math.max(DAYS_AS_A_HOME, days * 0.1);
  if (isHome && days < FEW_DAYS_RENTED) {
    return `You lived in it and rented it out for fewer than ${FEW_DAYS_RENTED} days. The IRS says to leave both the rent and the costs off this form.`;
  }
  const share = Math.round((personal / (personal + days)) * 1000) / 10;
  const split = `You used it yourself ${personal} of ${personal + days} days. In most cases ${share}% of each cost can’t be deducted. This sheet doesn’t take that out.`;
  return isHome ? `${split} It also counts as your home, which can limit the rest.` : split;
}
