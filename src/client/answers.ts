import type { Earnings, PropertyEarnings } from '../shared/earnings.ts';
import { type Equipment, equipmentName } from '../shared/equipment.ts';
import { dayName, dayOf, deadline, listOf, longDay, monthName, wholeAmount } from '../shared/format.ts';
import { firstNamesOf } from '../shared/letters.ts';
import { dollars, fromCents, toCents } from '../shared/money.ts';
import type {
  Bill,
  FileRecord,
  Lease,
  LeaseDetail,
  ListingDetail,
  Message,
  PropertyWithOwners,
  YearSummary,
} from '../shared/records.ts';
import type { Repair } from '../shared/repairs.ts';
import { isTurnOf, type Signing } from '../shared/signing.ts';
import type { TaxOverview } from '../shared/taxes.ts';
import { isEnglish, known, plural, t } from '../shared/translate.ts';
import { needsLook } from './equipment.ts';
import { statusWords } from './listings.ts';
import { hasLeft, isRunning, standingWords } from './rent.ts';
import { isExpired, signingWords } from './signing.ts';
import { isWorthProtesting, verdictWords } from './tax-words.ts';

/** Who could live at a rental, and who does. */
export interface Renters {
  units: Pick<PropertyWithOwners['units'][number], 'id' | 'name'>[];
  leases: Lease[];
}

interface Standing {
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

function standingOf({ units, leases }: Renters, today: string): Standing {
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
const nextIn = (leases: Lease[], today: string): Lease | undefined =>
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

const lateWords = (late: Lease[]): string =>
  isMany(late) ? t`${namesOrCount(late)} are late` : t`${namesOrCount(late)} is late`;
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

/** All rentals in one sentence. Each unit counts as a home. */
export function rentalsSentence(rentals: Renters[], today: string): string {
  const [first, ...others] = rentals;
  if (first && others.length === 0) return rentalSentence(first, today);
  const each = rentals.map((renters) => standingOf(renters, today));
  const total = each.reduce((sum, one) => sum + one.total, 0);
  const isBare = ({ here, total: homes }: Standing) => here.length === 0 && homes === 1;
  const empty = each.reduce((sum, one) => sum + (isBare(one) ? 1 : one.empty), 0);
  const late = each.flatMap((one) => one.late);
  if (each.every(({ here }) => here.length === 0)) {
    return t`Nobody lives in any of your ${total} homes right now.`;
  }
  const emptyOnes = empty === 1 ? t`1 of ${total} homes is empty` : t`${empty} of ${total} homes are empty`;
  if (late.length > 0) {
    return empty > 0 ? t`${lateWithRent(late)}, and ${emptyOnes}.` : t`${lateWithRent(late)}.`;
  }
  const isOpen = each.some(({ owed }) => owed.length > 0);
  if (empty > 0) return isOpen ? t`${emptyOnes}.` : t`${emptyOnes}. Everybody else’s rent is in.`;
  return isOpen ? t`All ${total} homes are rented.` : t`All ${total} homes are rented, and the rent is in.`;
}

/** What came in this month, and who is late. Needs the past leases, too: somebody can pay and then move out or renew. */
export function moneySentence(leases: Lease[], today: string): string {
  const add = (part: 'due' | 'paid') =>
    leases.reduce((cents, { thisMonth }) => cents + toCents(thisMonth[part]), 0);
  const [due, paid] = [add('due'), add('paid')];
  const month = monthName(today);
  const late = leases.filter((lease) => lease.isLate && !hasLeft(lease, today));
  const hasMoreToCome = leases.some(({ nextRentOn }) => nextRentOn?.slice(0, 7) === today.slice(0, 7));
  const isIn = () => {
    if (due === 0) {
      return hasMoreToCome ? t`No rent has come due in ${month} yet.` : t`No rent is due in ${month}.`;
    }
    const all = wholeAmount(fromCents(due));
    if (paid < due) return t`${wholeAmount(fromCents(paid))} of ${all} is in for ${month}.`;
    return hasMoreToCome
      ? t`All the rent due so far in ${month} is in, ${all}.`
      : t`All the rent for ${month} is in, ${all}.`;
  };
  return late.length === 0 ? isIn() : [isIn(), t`${lateWords(late)}.`].join(isEnglish() ? ' ' : '');
}

/** Also counts what people who moved out still owe. */
export function rentAnswer(leases: Lease[], today: string): string {
  const open = leases.reduce((sum, { balance }) => sum + Math.max(0, toCents(balance)), 0);
  if (open > 0) return t`${roundly(fromCents(open))} still to come`;
  return leases.some((lease) => isRunning(lease, today))
    ? t`Everybody has paid`
    : t`Nobody lives in your rentals right now`;
}

function moveInWords(lease: Lease, today: string): string {
  const [who, day] = [everybodyIn([lease]), longDay(lease.startsOn, today)];
  return isMany([lease]) ? t`${who} move in on ${day}` : t`${who} moves in on ${day}`;
}

/** One line for everything that somebody owes, when it's on more than one lease. */
const together = (only: Lease, owed: Lease[]): Lease => ({
  ...only,
  balance: fromCents(owed.reduce((sum, { balance }) => sum + toCents(balance), 0)),
  openSince: owed.flatMap(({ openSince }) => openSince ?? []).toSorted()[0] ?? null,
  isLate: owed.some(({ isLate }) => isLate),
});

export function tenantsAnswer(renters: Renters, today: string): string {
  const { here, owed, late, empty, total } = standingOf(renters, today);
  const [only] = here;
  const next = nextIn(renters.leases, today);
  if (!only) return next ? moveInWords(next, today) : t`No lease yet`;
  if (total === 1) return standingWords(owed.length === 0 ? only : together(only, owed), today);
  const rented = t`${total - empty} of ${total} units rented`;
  return late.length > 0 ? t`${rented}. ${lateWords(late)}` : rented;
}

/** Without a sign or cents. */
const roundly = (amount: string): string =>
  wholeAmount(fromCents(Math.abs(Math.round(toCents(amount) / 100) * 100)));

/** `spent` is everything that went out for it that year. */
export function moneyAnswer(one: PropertyEarnings | undefined, spent: string, year: number): string {
  if (one && toCents(one.rent) > 0) {
    return toCents(one.left) < 0
      ? t`${roundly(one.left)} short in ${year}, after everything`
      : t`Made ${roundly(one.left)} in ${year}, after everything`;
  }
  return toCents(spent) > 0 ? t`Spent ${roundly(spent)} in ${year}` : t`Nothing in ${year} yet`;
}

export function billsAnswer(bills: Bill[], today: string): string {
  const open = bills
    .filter(({ expenseId }) => expenseId === null)
    .toSorted((a, b) => a.dueOn.localeCompare(b.dueOn));
  const next = open.find(({ paysItself }) => !paysItself);
  if (next) {
    const words = [known(next.title), deadline(next.dueOn, today)].join(t`, `);
    return next.dueOn < today ? words : t`Next is ${words}`;
  }
  const [itself] = open;
  return itself
    ? t`${known(itself.title)} pays itself on ${dayName(itself.dueOn, today)}`
    : t`Nothing to pay`;
}

export function repairsAnswer(repairs: Repair[]): string {
  const open = repairs.filter(({ status }) => status !== 'done');
  const [only] = open;
  if (!only) return t`Nothing to fix`;
  return open.length === 1 ? only.title : plural(open.length, 'open repair');
}

/** What's broken comes before what is getting old. */
export function houseAnswer(repairs: Repair[], things: Equipment[], today: string): string {
  const look = things.find((one) => needsLook(one, today));
  const isFine = repairs.every(({ status }) => status === 'done');
  return look && isFine ? t`${known(equipmentName(look))} needs a look` : repairsAnswer(repairs);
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

export function adsAnswer(listings: ListingDetail[]): string {
  const isUp = ({ isOpen, posts }: ListingDetail) =>
    isOpen || posts.some(({ takenDownOn }) => takenDownOn === null);
  const open = listings.filter((one) => one.status !== 'closed' || isUp(one));
  const [only] = open;
  if (!only) return t`Nothing for rent`;
  return open.length === 1 ? statusWords(only) : plural(open.length, 'ad');
}

export function outToSignAnswer(signings: Signing[], now: Date): string {
  const out = signings.filter((one) => one.status === 'out' && !isExpired(one, now)).length;
  return out > 0 ? t`${out} out to sign` : t`Leases, notices, and more for Texas`;
}

export function makesAnswer({ all, year }: Pick<Earnings, 'all' | 'year'>): string {
  if (all === null) return t`No rent in ${year} yet`;
  return toCents(all.perMonth) < 0
    ? t`${roundly(all.perMonth)} a month short, after everything`
    : t`${roundly(all.perMonth)} a month, after everything`;
}

export function spentAnswer({ properties }: YearSummary, year: number): string {
  const cents = properties.reduce(
    (sum, one) =>
      sum + toCents(one.deductibleTotal) + toCents(one.improvementTotal) + toCents(one.principalTotal),
    0,
  );
  if (cents === 0) return t`Nothing in ${year} yet`;
  const amount = roundly(fromCents(cents));
  return cents < 0 ? t`${amount} back in ${year}` : t`${amount} in ${year}`;
}

export const bankAnswer = (open: number): string =>
  open === 0 ? t`Nothing to look at` : t`${plural(open, 'line')} to look at`;

export function taxesAnswer(properties: TaxOverview['properties']): string {
  const worth = properties.filter(isWorthProtesting).length;
  if (worth > 0) return t`${worth} worth protesting`;
  const [first, ...others] = properties.flatMap(({ case: found }) => found ?? []);
  if (!first) return t`Is the county charging too much?`;
  const isSame = first.verdict !== 'protest' && others.every(({ verdict }) => verdict === first.verdict);
  return isSame ? verdictWords(first).title : t`Nothing worth protesting`;
}
