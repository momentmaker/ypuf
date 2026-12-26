import type { PropertyEarnings } from '../shared/earnings.ts';
import { type Equipment, equipmentName } from '../shared/equipment.ts';
import { dayName, dayOf, deadline, listOf, longDay, wholeAmount } from '../shared/format.ts';
import { firstNamesOf } from '../shared/letters.ts';
import { dollars, fromCents, toCents } from '../shared/money.ts';
import type { Bill, FileRecord, Lease, LeaseDetail, Message, PropertyWithOwners } from '../shared/records.ts';
import type { Repair } from '../shared/repairs.ts';
import type { Signing } from '../shared/signing.ts';
import { known, plural, t } from '../shared/translate.ts';
import { needsLook } from './equipment.ts';
import { standingWords } from './rent.ts';

/** Who could live at a rental, and who does. */
export interface Renters {
  units: Pick<PropertyWithOwners['units'][number], 'id' | 'name'>[];
  leases: Lease[];
}

interface Standing {
  here: Lease[];
  late: Lease[];
  /** Units that nobody has. */
  empty: number;
  /** How many could be rented. */
  total: number;
}

function standingOf({ units, leases }: Renters, today: string): Standing {
  const here = leases.filter(({ movedOutOn, startsOn }) => movedOutOn === null && startsOn <= today);
  const isTaken = (id: string) => here.some(({ unitId }) => unitId === null || unitId === id);
  return {
    here,
    late: here.filter(({ isLate }) => isLate),
    empty: units.filter(({ id }) => !isTaken(id)).length,
    total: Math.max(1, units.length),
  };
}

const everybodyIn = (leases: Lease[]): string => firstNamesOf(leases.flatMap(({ tenants }) => tenants));
const isMany = (leases: Lease[]): boolean => leases.flatMap(({ tenants }) => tenants).length > 1;

const lateWords = (late: Lease[]): string =>
  isMany(late) ? t`${everybodyIn(late)} are late` : t`${everybodyIn(late)} is late`;

const emptyWords = (empty: number): string =>
  empty === 1 ? t`1 unit is empty` : t`${empty} units are empty`;

/** The whole page in one sentence: who lives there, and whether the rent is in. */
export function rentalSentence(renters: Renters, today: string): string {
  const { here, late, empty, total } = standingOf(renters, today);
  if (here.length === 0) {
    const next = renters.leases.find(({ movedOutOn, startsOn }) => movedOutOn === null && startsOn > today);
    if (!next) return t`Nobody lives here right now.`;
    const [who, day] = [everybodyIn([next]), longDay(next.startsOn, today)];
    return isMany([next])
      ? t`Nobody lives here yet. ${who} move in on ${day}.`
      : t`Nobody lives here yet. ${who} moves in on ${day}.`;
  }
  if (late.length > 0) {
    const words = isMany(late)
      ? t`${everybodyIn(late)} are late with the rent`
      : t`${everybodyIn(late)} is late with the rent`;
    return empty > 0 ? t`${words}, and ${emptyWords(empty)}.` : t`${words}.`;
  }
  const isOpen = here.some(({ balance }) => toCents(balance) > 0);
  if (empty > 0) {
    return isOpen ? t`${emptyWords(empty)}.` : t`${emptyWords(empty)}. Everybody else’s rent is in.`;
  }
  if (total > 1) {
    return isOpen ? t`All ${total} units are rented.` : t`All ${total} units are rented, and the rent is in.`;
  }
  const live = isMany(here) ? t`${everybodyIn(here)} live here` : t`${everybodyIn(here)} lives here`;
  return isOpen ? t`${live}. The rent isn’t in yet.` : t`${live}, and the rent is in.`;
}

export function tenantsAnswer(renters: Renters, today: string): string {
  const { here, late, empty, total } = standingOf(renters, today);
  const [only] = here;
  if (!only) return t`No lease yet`;
  if (total === 1) return standingWords(only, today);
  const rented = t`${total - empty} of ${total} units rented`;
  return late.length > 0 ? t`${rented}. ${lateWords(late)}` : rented;
}

/** `spent` is everything that went out for it that year. */
export function moneyAnswer(one: PropertyEarnings | undefined, spent: string, year: number): string {
  const roundly = (amount: string) =>
    wholeAmount(fromCents(Math.abs(Math.round(toCents(amount) / 100) * 100)));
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
    const words = t`${known(next.title)}, ${deadline(next.dueOn, today)}`;
    return next.dueOn < today ? words : t`Next is ${words}`;
  }
  const [itself] = open;
  return itself
    ? t`${known(itself.title)} pays itself on ${dayName(itself.dueOn, today)}`
    : t`Nothing to pay`;
}

/** What's broken comes before what is getting old. */
export function houseAnswer(repairs: Repair[], things: Equipment[], today: string): string {
  const open = repairs.filter(({ status }) => status !== 'done');
  const [only] = open;
  if (only) return open.length === 1 ? only.title : plural(open.length, 'open repair');
  const [look] = things.filter((one) => needsLook(one, today));
  return look ? t`${known(equipmentName(look))} needs a look` : t`Nothing to fix`;
}

export function countOfFiles(files: Pick<FileRecord, 'kind'>[]): string {
  const photos = files.filter(({ kind }) => kind === 'photo').length;
  const papers = files.length - photos;
  const words = [photos > 0 && plural(photos, 'photo'), papers > 0 && plural(papers, 'paper')];
  return files.length === 0 ? t`None yet` : listOf(words.filter((one) => one !== false));
}

/** The papers of one lease. What somebody still has to sign comes first. */
export function papersAnswer(
  files: Pick<FileRecord, 'kind'>[],
  signings: Pick<Signing, 'status' | 'title'>[],
): string {
  const out = signings.filter(({ status }) => status === 'out');
  const [only] = out;
  if (only) return out.length === 1 ? t`${known(only.title)} is out to sign` : t`${out.length} out to sign`;
  const signed = signings.filter(({ status }) => status === 'done').length;
  if (signed === 0) return countOfFiles(files);
  const words = t`${signed} signed`;
  return files.length === 0 ? words : [words, countOfFiles(files)].join(t`, `);
}

/** Where one lease stands. */
export function leaseSentence(lease: Lease, today: string): string {
  const { movedOutOn, startsOn, renewedById, balance, openSince, isLate, nextRentOn } = lease;
  const [who, isSeveral] = [everybodyIn([lease]), isMany([lease])];
  if (movedOutOn !== null) {
    const day = longDay(movedOutOn, today);
    if (movedOutOn > today) return isSeveral ? t`${who} move out on ${day}.` : t`${who} moves out on ${day}.`;
    const out = t`${who} moved out on ${day}.`;
    const isSettled = lease.depositSettledOn !== null || toCents(lease.deposit) === 0;
    return isSettled ? out : t`${out} The ${dollars(lease.deposit)} deposit isn’t settled yet.`;
  }
  if (renewedById !== null) return t`A new lease follows this one.`;
  if (startsOn > today) {
    const day = longDay(startsOn, today);
    return isSeveral ? t`${who} move in on ${day}.` : t`${who} moves in on ${day}.`;
  }
  if (toCents(balance) > 0 && openSince !== null) {
    const since = dayName(openSince, today);
    const how = isLate ? t`late since ${since}` : t`open since ${since}`;
    return isSeveral
      ? t`${who} owe ${dollars(balance)}, ${how}.`
      : t`${who} owes ${dollars(balance)}, ${how}.`;
  }
  const paid = isSeveral ? t`${who} are paid up.` : t`${who} is paid up.`;
  return nextRentOn === null ? paid : t`${paid} The next rent comes on ${longDay(nextRentOn, today)}.`;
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
