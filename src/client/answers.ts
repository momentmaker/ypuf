import { dayName, dayOf, listOf, longDay, monthName, wholeAmount } from '../shared/format.ts';
import { firstNamesOf } from '../shared/letters.ts';
import { dollars, fromCents, toCents } from '../shared/money.ts';
import type { FileRecord, Lease, LeaseDetail, Message, PropertyWithOwners } from '../shared/records.ts';
import { isTurnOf, type Signing } from '../shared/signing.ts';
import { isEnglish, known, plural, t } from '../shared/translate.ts';
import { hasLeft, isRunning } from './rent.ts';
import { isExpired, signingWords } from './signing.ts';

/** Who could live at a rental, and who does. */
export interface Renters {
  units: Pick<PropertyWithOwners['units'][number], 'id' | 'name'>[];
  leases: Lease[];
}

export interface Standing {
  /** The leases that run today. */
  here: Lease[];
  /** Whatever these people haven't paid, also on a lease before this one or on the next. */
  owed: Lease[];
  late: Lease[];
  /** Units that nobody has. */
  empty: number;
  /** How many could be rented. */
  total: number;
}

export function standingOf({ units, leases }: Renters, today: string): Standing {
  const here = leases.filter((lease) => isRunning(lease, today));
  const isTheirs = (lease: Lease) =>
    !hasLeft(lease, today) && (lease.startsOn <= today || lease.renewsId !== null);
  const owed = leases.filter((lease) => isTheirs(lease) && toCents(lease.balance) > 0);
  const isTaken = (unit: string) => here.some(({ unitId }) => unitId === null || unitId === unit);
  return {
    here,
    owed,
    late: owed.filter(({ isLate }) => isLate),
    empty: units.filter(({ id }) => !isTaken(id)).length,
    total: Math.max(1, units.length),
  };
}

/** New people, and not a renewal. */
export const nextIn = (leases: Lease[], today: string): Lease | undefined =>
  leases.find(({ leftOn, renewsId, startsOn }) => leftOn === null && renewsId === null && startsOn > today);

/** Each of them once, also when they have more than one lease. The same name at another rental is somebody else. */
const peopleIn = (leases: Lease[]): Lease['tenants'] => [
  ...new Map(
    leases.flatMap(({ propertyId, tenants }) =>
      tenants.map((one) => [JSON.stringify([propertyId, one.name]), one]),
    ),
  ).values(),
];
const everybodyIn = (leases: Lease[]): string => firstNamesOf(peopleIn(leases));
const isMany = (leases: Lease[]): boolean => peopleIn(leases).length > 1;

/** More names than this, and nobody reads them. */
const MOST_NAMES = 3;
const namesOrCount = (late: Lease[]): string => {
  const names = peopleIn(late).map((one) => firstNamesOf([one]));
  const canName = names.length <= MOST_NAMES && new Set(names).size === names.length;
  return canName ? everybodyIn(late) : plural(names.length, 'tenant');
};

const lateWithRent = (late: Lease[]): string =>
  isMany(late)
    ? t`${namesOrCount(late)} are late with the rent`
    : t`${namesOrCount(late)} is late with the rent`;

const emptyWords = (empty: number): string =>
  empty === 1 ? t`1 unit is empty` : t`${empty} units are empty`;

/** The whole page in one sentence: who lives there, and whether the rent is in. */
export function rentalSentence(renters: Renters, today: string): string {
  const { here, owed, late, empty, total } = standingOf(renters, today);
  const isOpen = owed.length > 0;
  if (here.length === 0) {
    const next = nextIn(renters.leases, today);
    if (!next) return t`Nobody lives here right now.`;
    return t`Nobody lives here yet. ${moveInWords(next, today)}.`;
  }
  if (late.length > 0) {
    const words = lateWithRent(late);
    return empty > 0 ? t`${words}, and ${emptyWords(empty)}.` : t`${words}.`;
  }
  if (empty > 0) {
    return isOpen ? t`${emptyWords(empty)}.` : t`${emptyWords(empty)}. Everybody else’s rent is in.`;
  }
  if (total > 1) {
    return isOpen ? t`All ${total} units are rented.` : t`All ${total} units are rented, and the rent is in.`;
  }
  const live = isMany(here) ? t`${everybodyIn(here)} live here` : t`${everybodyIn(here)} lives here`;
  return isOpen ? t`${live}. The rent isn’t in yet.` : t`${live}, and the rent is in.`;
}

/** What came in this month. Needs the past leases, too: somebody can pay and then move out or renew. */
export function moneySentence(leases: Lease[], today: string): string {
  const add = (part: 'due' | 'paid') =>
    leases.reduce((cents, { thisMonth }) => cents + toCents(thisMonth[part]), 0);
  const [due, paid] = [add('due'), add('paid')];
  const month = monthName(today);
  const hasMoreToCome = leases.some(({ nextRentOn }) => nextRentOn?.slice(0, 7) === today.slice(0, 7));
  if (due === 0) {
    return hasMoreToCome ? t`No rent has come due in ${month} yet.` : t`No rent is due in ${month}.`;
  }
  const open = roundly(fromCents(due - paid));
  if (paid <= 0) return t`${open} isn’t in yet.`;
  if (paid < due) return t`${roundly(fromCents(paid))} is in. ${open} isn’t.`;
  return hasMoreToCome ? t`All the rent due so far in ${month} is in.` : t`All the rent for ${month} is in.`;
}

export function moveInWords(lease: Lease, today: string): string {
  const [who, day] = [everybodyIn([lease]), longDay(lease.startsOn, today)];
  return isMany([lease]) ? t`${who} move in on ${day}` : t`${who} moves in on ${day}`;
}

/** Without a sign or cents, unless cents are all there is. */
export function roundly(amount: string): string {
  const cents = Math.abs(toCents(amount));
  const whole = Math.round(cents / 100) * 100;
  return wholeAmount(fromCents(whole === 0 ? cents : whole));
}

export function countOfFiles(files: Pick<FileRecord, 'kind'>[]): string {
  const photos = files.filter(({ kind }) => kind === 'photo').length;
  const papers = files.length - photos;
  const words = [photos > 0 && plural(photos, 'photo'), papers > 0 && plural(papers, 'paper')];
  return files.length === 0 ? t`None yet` : listOf(words.filter((one) => one !== false));
}

const isMyTurn = ({ signers }: Signing): boolean =>
  signers.some((one) => one.role === 'Landlord' && one.email === null && isTurnOf(one, signers));

/**
 * The papers of one lease. What somebody still has to sign comes first, the owner before everybody else. A no, or one
 * that ran out, only counts while nothing newer went out.
 */
export function papersAnswer(files: Pick<FileRecord, 'kind'>[], signings: Signing[], now: Date): string {
  const newest = signings
    .filter(({ status }) => status !== 'taken_back')
    .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt));
  const say = (one: Signing) => t`${known(one.title)}: ${signingWords(one, now)}`;
  const out = newest.filter((one) => one.status === 'out' && !isExpired(one, now));
  const mine = out.find(isMyTurn);
  if (mine) return say(mine);
  const [only, second] = out;
  if (only) return second ? t`${out.length} out to sign` : say(only);
  const [last] = newest;
  if (last && last.status !== 'done') return say(last);
  const signed = newest.filter(({ status }) => status === 'done').length;
  if (signed === 0) return countOfFiles(files);
  const words = t`${signed} signed`;
  return files.length === 0 ? words : [words, countOfFiles(files)].join(t`, `);
}

/** Where one lease stands. */
export function leaseSentence(lease: Lease, today: string): string {
  const { movedOutOn, leftOn, startsOn, renewsId, renewedOn, balance, openSince, isLate, nextRentOn } = lease;
  const [who, isSeveral] = [everybodyIn([lease]), isMany([lease])];
  const isOpen = toCents(balance) > 0 && openSince !== null;
  const still = isSeveral
    ? t`${who} still owe ${dollars(balance)}.`
    : t`${who} still owes ${dollars(balance)}.`;
  const andOpen = (words: string) => (isOpen ? [words, still].join(isEnglish() ? ' ' : '') : words);
  if (leftOn !== null && leftOn <= today) {
    const out = andOpen(t`${who} moved out on ${longDay(leftOn, today)}.`);
    // A renewal took the deposit along.
    const isSettled = movedOutOn === null || lease.depositSettledOn !== null || toCents(lease.deposit) === 0;
    return isSettled ? out : t`${out} The ${dollars(lease.deposit)} deposit isn’t settled yet.`;
  }
  if (leftOn !== null) {
    const day = longDay(leftOn, today);
    return andOpen(isSeveral ? t`${who} move out on ${day}.` : t`${who} moves out on ${day}.`);
  }
  if (renewedOn !== null && renewedOn <= today) return andOpen(t`A new lease follows this one.`);
  if (startsOn > today) {
    return renewsId === null
      ? t`${moveInWords(lease, today)}.`
      : t`The new lease with ${who} starts on ${longDay(startsOn, today)}.`;
  }
  if (isOpen) {
    const since = dayName(openSince, today);
    const how = isLate ? t`late since ${since}` : t`open since ${since}`;
    return isSeveral
      ? t`${who} owe ${dollars(balance)}, ${how}.`
      : t`${who} owes ${dollars(balance)}, ${how}.`;
  }
  const paid = isSeveral ? t`${who} are paid up.` : t`${who} is paid up.`;
  if (nextRentOn !== null) return t`${paid} The next rent comes on ${longDay(nextRentOn, today)}.`;
  return renewedOn === null ? paid : t`${paid} The new lease starts on ${longDay(renewedOn, today)}.`;
}

/** `messages` is newest first. */
export function messagesAnswer(messages: Pick<Message, 'sentAt'>[], today: string): string {
  const waiting = messages.filter(({ sentAt }) => sentAt === null).length;
  if (waiting > 0) return t`${waiting} ready to send`;
  const last = messages
    .map(({ sentAt }) => sentAt ?? '')
    .toSorted()
    .at(-1);
  return last ? t`Last one on ${dayName(dayOf(last), today)}` : t`None yet`;
}

/** How many rooms somebody took notes or photos of. */
export const roomsAt = ({ notes, photos }: LeaseDetail['condition'], moment: 'in' | 'out'): number =>
  new Set([...notes, ...photos].filter((one) => one.moment === moment).map(({ room }) => room)).size;

export function roomsAnswer(condition: LeaseDetail['condition']): string {
  const [movedIn, movedOut] = [roomsAt(condition, 'in'), roomsAt(condition, 'out')];
  const words = [
    movedIn > 0 && t`${plural(movedIn, 'room')} at move-in`,
    movedOut > 0 && t`${plural(movedOut, 'room')} at move-out`,
  ].filter((one) => one !== false);
  return words.length === 0 ? t`No photos yet` : words.join(t`, `);
}
