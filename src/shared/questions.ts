import type { Asked, Home, HomeProperty } from './home.ts';
import { toCents } from './money.ts';
import { mailLines } from './need-words.ts';

export interface AskedAt {
  need: Asked;
  home: HomeProperty;
}

/** Things that are alike and get one answer. Most have only one thing in them. */
export type Question = [AskedAt, ...AskedAt[]];

const NO_DEADLINE = '9999-12-31';

/** What waits since a day comes before what is due after it. */
function deadlineOf(need: Asked): string {
  return need.due ?? ('since' in need ? need.since : null) ?? NO_DEADLINE;
}

const centsOf = (need: Asked): number =>
  toCents(need.amount ?? ('estimate' in need ? need.estimate : null) ?? '0');

/** The nearest deadline first, then the largest amount. */
export function byUrgency(a: Asked | undefined, b: Asked | undefined): number {
  if (!a || !b) return Number(!a) - Number(!b);
  return deadlineOf(a).localeCompare(deadlineOf(b)) || centsOf(b) - centsOf(a);
}

/** The same for things that can be answered together. What has to do with one person or one visit stays alone. */
function alikeKey({ need, home }: AskedAt): string {
  switch (need.kind) {
    case 'bill':
      return `bill ${need.title.toLowerCase()} ${need.amount === null ? 'open' : 'known'}`;
    case 'receipt':
    case 'message':
    case 'protest':
      return need.kind;
    case 'request':
      return `request ${need.agent}`;
    case 'application':
      return `application ${home.id} ${need.unit ?? ''}`;
    case 'deadline':
      return need.about === 'lease_end' ? 'lease_end' : `${need.kind} ${need.id}`;
    default:
      return `${need.kind} ${need.id}`;
  }
}

/** Stays the same while the things in it get done one by one. */
export const questionKey = ([first]: Question): string => alikeKey(first);

const everythingIn = (homes: readonly HomeProperty[]): AskedAt[] =>
  homes.flatMap((home) => home.needs.map((need) => ({ need, home })));

/** What needs an answer today, the most urgent first. Things that are alike are one question. */
export function questionsOf(homes: readonly HomeProperty[]): Question[] {
  const now = everythingIn(homes)
    .filter(({ need }) => need.waitsUntil === null)
    .toSorted((a, b) => byUrgency(a.need, b.need));
  const questions = new Map<string, Question>();
  for (const one of now) {
    const key = alikeKey(one);
    const alike = questions.get(key);
    if (alike) alike.push(one);
    else questions.set(key, [one]);
  }
  return [...questions.values()];
}

/** What ypuf holds back for now, by the day that it comes back. */
export const waitingIn = (homes: readonly HomeProperty[]): AskedAt[] =>
  everythingIn(homes)
    .filter(({ need }) => need.waitsUntil !== null)
    .toSorted((a, b) => (a.need.waitsUntil ?? '').localeCompare(b.need.waitsUntil ?? ''));

/** The mailbox without the bills that can wait. */
export const mailForNow = (mailbox: Home['mailbox']): Home['mailbox'] => ({
  ...mailbox,
  bills: mailbox.bills.filter((bill) => bill.waitsUntil === null),
});

/** Whether the mailbox asks for something now. */
export const hasMail = (mailbox: Home['mailbox']): boolean =>
  mailbox.waitsUntil === null && mailLines(mailForNow(mailbox)).length > 0;

/** How much needs the owner today: every question that the home screen asks, and the mailbox as one more. */
export const thingsToDo = ({ homes, mailbox }: Pick<Home, 'homes' | 'mailbox'>): number =>
  questionsOf(homes).length + Number(hasMail(mailbox));

/** Whether a house has its light on. */
export const isAsking = ({ needs }: Pick<HomeProperty, 'needs'>): boolean =>
  needs.some((need) => need.waitsUntil === null);

/** Only the street makes offers, where a wrong answer can be taken back. */
export const withoutOffers = (home: HomeProperty): HomeProperty => ({
  ...home,
  needs: home.needs.filter(({ kind }) => kind !== 'offer'),
});

/** Homes with their light on come first. Otherwise in the order they were in. */
export const litFirst = <Home extends Pick<HomeProperty, 'needs'>>(homes: Home[]): Home[] =>
  homes.toSorted((a, b) => Number(isAsking(b)) - Number(isAsking(a)));
