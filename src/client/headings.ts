import { daysBetween } from '../shared/dates.ts';
import type { Earnings } from '../shared/earnings.ts';
import { longDay } from '../shared/format.ts';
import { toCents } from '../shared/money.ts';
import type { Bill, Lease, ListingDetail } from '../shared/records.ts';
import type { Repair } from '../shared/repairs.ts';
import type { Signing } from '../shared/signing.ts';
import { known, plural, t } from '../shared/translate.ts';
import { roundly } from './answers.ts';
import { nextToPay } from './bills.ts';
import { openAds } from './listings.ts';
import { isRunning, owedIn } from './rent.ts';
import { isMyTurn, isOut } from './signing.ts';

/* What a page says at the top: the answer that somebody came for, instead of the page's name. */

/** Also counts what people who moved out still owe. */
export function rentHeading(leases: Lease[], today: string): string {
  const open = owedIn(leases);
  if (toCents(open) > 0) return t`${roundly(open)} isn’t in yet.`;
  return leases.some((lease) => isRunning(lease, today))
    ? t`Everybody has paid.`
    : t`Nobody rents from you right now.`;
}

export function repairsHeading(repairs: Repair[]): string {
  const open = repairs.filter(({ status }) => status !== 'done').length;
  return open === 0 ? t`Nothing to fix.` : t`${plural(open, 'thing')} to fix.`;
}

export function billsHeading(bills: Bill[], today: string): string {
  const next = nextToPay(bills);
  if (!next) return t`Nothing to pay.`;
  const { title, amount, dueOn } = next;
  const days = daysBetween(today, dueOn);
  if (days < 0) return t`${plural(-days, 'day')} late: ${known(title)}.`;
  const what = amount === null ? known(title) : roundly(amount);
  return days === 0 ? t`${what} is due today.` : t`Next: ${what} by ${longDay(dueOn, today)}.`;
}

export function keptHeading({ all, year }: Pick<Earnings, 'all' | 'year'>, thisYear: number): string {
  if (all === null) return t`No money in ${year} yet.`;
  const amount = roundly(all.perMonth);
  if (toCents(all.perMonth) < 0) {
    return year === thisYear
      ? t`Your rentals cost you ${amount} a month.`
      : t`Your rentals cost you ${amount} a month in ${year}.`;
  }
  return year === thisYear ? t`You keep ${amount} a month.` : t`You kept ${amount} a month in ${year}.`;
}

/** What only the owner can do comes before what everybody waits for. */
export function papersHeading(signings: Signing[], now: Date): string {
  const out = signings.filter((one) => isOut(one, now));
  const mine = out.filter(isMyTurn).length;
  if (mine > 0) {
    return mine === 1 ? t`1 paper waits for you to sign it.` : t`${mine} papers wait for you to sign them.`;
  }
  if (out.length === 0) return t`Nothing is out to sign.`;
  return out.length === 1 ? t`1 paper is out to sign.` : t`${out.length} papers are out to sign.`;
}

export function photosHeading(count: number, hasMore: boolean): string {
  if (count === 0) return t`No photos yet.`;
  return hasMore ? t`More than ${plural(count, 'photo')}.` : t`${plural(count, 'photo')}.`;
}

export function adsHeading(listings: ListingDetail[], nameFor: (listing: ListingDetail) => string): string {
  const [ad, another] = openAds(listings);
  if (!ad) return t`Nothing is for rent.`;
  if (another) return t`${openAds(listings).length} homes for rent.`;
  return ad.rent === null ? t`${nameFor(ad)} is for rent.` : t`${nameFor(ad)}, ${roundly(ad.rent)} a month.`;
}

/** With the name of a home when it's only about that one. */
export function spentHeading(total: string, year: number, home: string | null): string {
  const cents = toCents(total);
  const amount = roundly(total);
  if (home === null) {
    if (cents === 0) return t`Nothing spent in ${year} yet.`;
    return cents < 0 ? t`${amount} came back in ${year}.` : t`${amount} went out in ${year}.`;
  }
  if (cents === 0) return t`Nothing spent for ${home} in ${year} yet.`;
  return cents < 0
    ? t`${amount} came back for ${home} in ${year}.`
    : t`${amount} went out for ${home} in ${year}.`;
}

/** Until the year is over, more can still happen in it. */
export function taxHeading(left: number, year: number, today: string): string {
  if (left > 0) return t`${plural(left, 'question')} before ${year} is ready.`;
  return Number(today.slice(0, 4)) > year
    ? t`${year} is ready for your tax preparer.`
    : t`${year} is ready so far.`;
}
