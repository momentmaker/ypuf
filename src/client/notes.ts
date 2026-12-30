import type { Earnings } from '../shared/earnings.ts';
import { deadline } from '../shared/format.ts';
import type { Asked } from '../shared/home.ts';
import { fromCents, toCents } from '../shared/money.ts';
import type { Bill, Lease, ListingDetail, YearSummary } from '../shared/records.ts';
import type { Repair } from '../shared/repairs.ts';
import type { Signing } from '../shared/signing.ts';
import type { TaxOverview } from '../shared/taxes.ts';
import { plural, t } from '../shared/translate.ts';
import { moveInWords, nextIn, type Renters, roundly, standingOf } from './answers.ts';
import { householdOf, isRunning } from './rent.ts';
import { isExpired } from './signing.ts';
import { isWorthProtesting } from './tax-words.ts';

/*
 * The two or three words under a drawing. Empty when there is nothing to know, because a drawing that says "nothing"
 * is one more thing to read.
 */

/** Also counts what people who moved out still owe. A lamp can be on for something else, such as a lease that ends. */
export function rentNote(leases: Lease[], today: string, isLit = false): string {
  const open = leases.reduce((sum, { balance }) => sum + Math.max(0, toCents(balance)), 0);
  if (open > 0) return t`${roundly(fromCents(open))} unpaid`;
  return !isLit && leases.some((lease) => isRunning(lease, today)) ? t`All in` : '';
}

/** The next one that somebody has to pay. */
export function billsNote(bills: Bill[], today: string): string {
  const [next] = bills
    .filter(({ expenseId, paysItself }) => expenseId === null && !paysItself)
    .toSorted((a, b) => a.dueOn.localeCompare(b.dueOn));
  return next ? deadline(next.dueOn, today) : '';
}

export function repairsNote(repairs: Repair[]): string {
  const open = repairs.filter(({ status }) => status !== 'done').length;
  return open > 0 ? t`${open} to fix` : '';
}

/** Also counts an ad for a home that's taken, as long as it's still up somewhere. */
export function adsNote(listings: ListingDetail[]): string {
  const isUp = ({ isOpen, posts }: ListingDetail) =>
    isOpen || posts.some(({ takenDownOn }) => takenDownOn === null);
  const open = listings.filter((one) => one.status !== 'closed' || isUp(one)).length;
  return open > 0 ? plural(open, 'ad') : '';
}

export function toSignNote(signings: Signing[], now: Date): string {
  const out = signings.filter((one) => one.status === 'out' && !isExpired(one, now)).length;
  return out > 0 ? t`${out} to sign` : '';
}

export function keptNote({ all }: Pick<Earnings, 'all'>): string {
  if (all === null) return '';
  const amount = roundly(all.perMonth);
  return toCents(all.perMonth) < 0 ? t`${amount} short a month` : t`${amount} a month`;
}

export function spentNote({ properties }: YearSummary): string {
  const cents = properties.reduce(
    (sum, one) =>
      sum + toCents(one.deductibleTotal) + toCents(one.improvementTotal) + toCents(one.principalTotal),
    0,
  );
  if (cents === 0) return '';
  const amount = roundly(fromCents(cents));
  return cents < 0 ? t`${amount} back` : amount;
}

export function taxesNote(properties: TaxOverview['properties']): string {
  const worth = properties.filter(isWorthProtesting).length;
  return worth > 0 ? t`${worth} to protest` : '';
}

export const bankNote = (open: number): string => (open > 0 ? plural(open, 'line') : '');

export interface Mark {
  words: string;
  /** Lit needs the owner, good is done, and plain is only worth knowing. */
  look: 'lit' | 'plain' | 'good';
}

/** How a rental stands, in a few marks under its house. One of them is lit whenever the house's windows are. */
export function marksOf(
  renters: Renters,
  needs: Pick<Asked, 'kind' | 'waitsUntil'>[],
  today: string,
): Mark[] {
  const { owed, late, empty, here, total } = standingOf(renters, today);
  const asking = needs.filter(({ waitsUntil }) => waitsUntil === null).map(({ kind }) => kind);
  const next = nextIn(renters.leases, today);
  const marks: (Mark & { about?: Asked['kind'] })[] = [];
  const add = (words: string, about?: Asked['kind']) =>
    marks.push({ words, look: about && asking.includes(about) ? 'lit' : 'plain', ...(about && { about }) });

  const households = new Set(late.map(householdOf)).size;
  if (households > 0) add(total === 1 ? t`Late` : t`${households} late`, 'rent');
  const toFix = asking.filter((kind) => kind === 'repair').length;
  if (toFix > 0) add(t`${toFix} to fix`, 'repair');
  if (here.length === 0 && next) add(moveInWords(next, today));
  else if (here.length === 0) add(t`Empty`, 'application');
  else if (empty > 0) add(t`${empty} empty`, 'application');
  if (late.length === 0 && owed.length > 0) add(t`Rent isn’t in yet`);
  const others = asking.filter((kind) => !marks.some(({ about }) => about === kind)).length;
  if (others > 0)
    add(
      t`${others} to do`,
      asking.find((kind) => !marks.some(({ about }) => about === kind)),
    );

  return marks.length > 0 ? marks : [{ words: t`Rent is in`, look: 'good' }];
}
