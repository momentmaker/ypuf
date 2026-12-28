import type { EveryMonths } from '../../shared/bills.ts';
import { repeatWords } from '../../shared/bills.ts';
import { placeWords, unitWords } from '../../shared/buildings.ts';
import { CATEGORIES, type CategoryId } from '../../shared/categories.ts';
import { daysAfter, daysBetween } from '../../shared/dates.ts';
import { guessCategory } from '../../shared/expense-words.ts';
import { capitalize, dayName, longDay } from '../../shared/format.ts';
import { dollars, fromCents, toCents } from '../../shared/money.ts';
import type { Bill, ExpenseName, Lease, Tenant } from '../../shared/records.ts';
import type { JobId, Urgency } from '../../shared/repairs.ts';
import { t } from '../../shared/translate.ts';
import { type Draft, emptyDraft, SHARED, typeDraftName, typeVendor } from '../draft.ts';
import { namesOf, nextRent } from '../rent.ts';
import { dealIn } from './deal.ts';
import {
  type Books,
  type Heard,
  hear,
  livingAt,
  type Picked,
  type Purpose,
  type Where,
  whenOf,
  whereOf,
} from './heard.ts';
import { tenantsIn } from './named.ts';
import { isJustRent, isPaidToTenant, isRentIn, isTenantsDoing, moveIn, saysMove } from './shape.ts';
import {
  isBroken,
  isNoFact,
  isQuestion,
  isStore,
  jobIn,
  LATE_FEE_PAID,
  LATER,
  MONEY_IN,
  NOT_SPENT,
  PAID,
  urgencyOf,
  withoutPaid,
} from './vocabulary.ts';

export type Asks = 'where' | 'purpose' | 'amount' | 'day';

export type Change =
  | { as: 'rent'; leaseId: string; paidOn: string; amount: string; note: string | null }
  /** `before` is the day that was planned, for when somebody takes it back. */
  | {
      as: 'moved out';
      leaseId: string;
      movedOutOn: string;
      before: Pick<Lease, 'movedOutOn' | 'lastRent'>;
    }
  | { as: 'paid bill'; billId: string; clusterId: string; paidOn: string; amount: string }
  | { as: 'bill amount'; billId: string; clusterId: string; amount: string; before: string | null }
  | { as: 'expense'; clusterId: string; draft: Draft }
  | {
      as: 'repair';
      propertyId: string;
      unitId: string | null;
      title: string;
      job: JobId | null;
      urgency: Urgency;
      reportedBy: string | null;
      reportedContact: string | null;
    }
  | {
      as: 'bill';
      where: Where;
      title: string;
      category: CategoryId;
      amount: string;
      dueOn: string;
      everyMonths: EveryMonths | null;
    };

/** One way to read what somebody typed. */
export interface Reading {
  kind: Change['as'];
  title: string;
  /** What follows from it. */
  about: string;
  /** On the button. */
  save: string;
  /** For the note, once it's done. */
  done: string;
  /** What the words don't say. Stays the same once the person chose. */
  asks: Asks[];
  /** The rental it's for, once the words or the person said so. Null when it isn't about one. */
  where: Where | null;
  /** The rentals that fit, when a few do. Empty when any could be meant. */
  spots: Where[];
  /** Null while something is missing. */
  change: Change | null;
  /** An expense so far, for its whole form. */
  draft?: Draft;
}

/**
 * The best guess first. Empty when it's nothing that ypuf could write down, so it's something to look for.
 *
 * Rent and moves change what a tenant owes, so they need a sentence that says nothing else (`shape.ts`). A cost and a
 * repair can have any words in them, because those are what it's called.
 */
export function understand(typed: string, books: Books, picked: Picked = {}): Reading[] {
  const heard = hear(typed, books, picked);
  const { amount, tenants, shape, isDone, isLater } = heard;
  if (heard.typed === '' || isQuestion(heard.typed) || isElsewhere(heard)) return [];
  if (isNoFact(heard.typed)) return repairsOf(heard);
  const moves = movesOf(heard);
  if (moves.length > 0) return moves;
  if (saysMove(shape) && tenants.length > 0) return [];
  if (amount === null) {
    const known = isLater ? [] : (billsOf(heard) ?? rentsOf(heard));
    return known.length > 0 ? known : repairsOf(heard);
  }
  const isTheirs = isTenantsDoing(shape);
  if ((isLater && !isDone) || isToPay(heard)) {
    // "Marcus pays 1450 next Friday" is nothing yet, and "Marcus 1450 due Friday" no bill of the owner's.
    const isRent = tenants.length > 0 && /^(?:rent)?$/i.test(toPayFor(heard));
    return isTheirs || isRent ? [] : [amountOf(heard, amount) ?? newBillOf(heard, amount)];
  }
  if (tenants.length > 0 && isPaidToTenant(shape))
    return [expenseOf(heard, namesOf(tenants[0]?.tenants ?? []))];
  const rents = rentsOf(heard);
  if (rents.length > 0) return rents;
  if (isTheirs || isJustRent(shape) || MONEY_IN.test(heard.typed)) return [];
  const bills = billsOf(heard);
  if (bills) return bills;
  const [cost, repairs] = [expenseOf(heard), repairsOf(heard)];
  // "AC from 2019 is broken" has a year in it, and "roof repair 2000" maybe a price.
  const isYear = !heard.isPrice && !isDone && repairs.length > 0;
  return isYear ? [...repairsOf({ ...heard, rest: heard.counted }), cost] : [cost, ...repairs];
}

/** Something that nobody paid yet, or that comes again and again. */
const isToPay = ({ typed, day, isDue, isDone, books }: Heard): boolean =>
  isDue || (day !== null && day > books.today) || (!isDone && oftenIn(typed) !== undefined);

const isElsewhere = ({ typed, amount, rest, tenants }: Heard): boolean =>
  (amount !== null || PAID.test(typed)) &&
  NOT_SPENT.test(rest) &&
  !(tenants.length > 0 && LATE_FEE_PAID.test(typed));

function onDay(day: string, today: string): string {
  if (day === today) return t`today`;
  return day === daysAfter(today, -1) ? t`yesterday` : longDay(day, today);
}

const missing = (parts: Partial<Record<Asks, boolean>>): Asks[] =>
  (['where', 'purpose', 'amount', 'day'] as const).filter((part) => parts[part]);

type Words = string | false | null | undefined;

const listed = (...parts: Words[]): string => parts.filter(Boolean).join(t`, `);

/** Null when there is nothing to say. */
const sentence = (...parts: Words[]): string | null => {
  const words = capitalize(listed(...parts));
  return words === '' ? null : t`${words}.`;
};

const sentences = (...all: Words[]): string => all.filter(Boolean).join(' ');

/** A move is noted on the last lease, once others renewed it. Null when somebody of them isn't on that one. */
function lastOf(lease: Lease, leases: Lease[]): Lease | null {
  const next = leases.find(({ id }) => id === lease.renewedById);
  if (!next) return lease;
  const isEverybodyThere = lease.tenants.every(({ name }) =>
    next.tenants.some((other) => other.name === name),
  );
  return isEverybodyThere ? lastOf(next, leases) : null;
}

/** One of two who goes doesn't end the lease of the other one. */
const isEverybodyIn =
  ({ typed }: Heard) =>
  ({ tenants }: Lease): boolean =>
    tenants.every((tenant) => tenantsIn(typed, [{ tenants: [tenant] }]).value.length > 0);

function movesOf(heard: Heard): Reading[] {
  const { shape, day, laterDay, books, picked, isOneTenant } = heard;
  const move = moveIn(shape);
  if (!move || !isOneTenant) return [];
  const leaving = (heard.tenants.length > 0 ? heard.tenants.filter(isEverybodyIn(heard)) : livingAt(heard))
    .filter(({ leftOn }) => leftOn === null || leftOn > books.today)
    .flatMap((lease) => {
      const last = lastOf(lease, books.leases);
      return last ? [{ lease, last }] : [];
    });
  const { isToCome } = move;
  const said = move.on === 'laterDay' ? laterDay : move.on === 'day' ? day : null;
  const isAsked = said === null && (isToCome || move.on === 'someTime');
  const on = said ?? (isAsked ? (picked.on ?? null) : books.today);
  return leaving.map(({ lease, last }): Reading => {
    const names = namesOf(lease.tenants);
    const hasLeft = on === null ? !isToCome : on <= books.today;
    return {
      kind: 'moved out',
      title: hasLeft ? t`${names} moved out` : t`${names} will move out`,
      about: sentences(
        sentence(placeWords(lease.place), on !== null && onDay(on, books.today)),
        toCents(lease.deposit) > 0
          ? t`The rent stops then, and the clock for the deposit starts.`
          : t`The rent stops then.`,
      ),
      save: hasLeft ? t`Yes, they’re out` : t`Yes, write it down`,
      done: hasLeft ? t`${names} moved out.` : t`${names} will move out.`,
      asks: missing({ day: isAsked }),
      where: null,
      spots: [],
      change:
        on === null
          ? null
          : {
              as: 'moved out',
              leaseId: last.id,
              movedOutOn: on,
              before: { movedOutOn: last.movedOutOn, lastRent: last.lastRent },
            },
    };
  });
}

function rentsOf(heard: Heard): Reading[] {
  if (!heard.isOneTenant || !isRentIn(heard.shape)) return [];
  const renters = heard.tenants.length > 0 ? heard.tenants : livingAt(heard);
  return renters.map((lease) => rentOf(lease, heard));
}

function rentOf(lease: Lease, heard: Heard): Reading {
  const { amount, paidWith, books } = heard;
  const { on, isAsked } = whenOf(heard);
  const open = toCents(lease.balance);
  const paid = amount ?? (open > 0 ? lease.balance : nextRent(lease, books.today));
  const left = open - toCents(paid);
  const names = namesOf(lease.tenants);
  return {
    kind: 'rent',
    title: t`Rent from ${names}, ${dollars(paid)}`,
    about: sentences(
      sentence(placeWords(lease.place), on !== null && onDay(on, books.today), paidWith),
      left > 0
        ? t`${dollars(fromCents(left))} stays open.`
        : left === 0
          ? t`Then nothing is open.`
          : t`Then they’re ${dollars(fromCents(-left))} ahead.`,
    ),
    save: t`Put it in the books`,
    done: t`${dollars(paid)} from ${names} is in the books.`,
    asks: missing({ day: isAsked }),
    where: null,
    spots: [],
    change: on === null ? null : { as: 'rent', leaseId: lease.id, paidOn: on, amount: paid, note: paidWith },
  };
}

/** Words that say nothing about which bill it is. */
const AROUND_BILLS = new Set(
  'bill bills payment payments paid pay due dues care monthly yearly property the a for of my our to at'.split(
    ' ',
  ),
);
const wordsIn = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Those that the words name, the next one first. */
function openBills(words: string, { spots, books }: Heard): Bill[] {
  const said = wordsIn(words).filter((word) => !AROUND_BILLS.has(word));
  const isThere = ({ propertyId }: Bill) =>
    spots.length === 0 || propertyId === null || spots.some((spot) => spot.propertyId === propertyId);
  return books.bills
    .filter((bill) => bill.expenseId === null && isThere(bill))
    .filter((bill) => {
      const own = wordsIn(`${bill.title} ${bill.vendor ?? ''}`).filter((word) => !AROUND_BILLS.has(word));
      return said.length > 0 && said.every((word) => own.includes(word));
    })
    .toSorted((a, b) => a.dueOn.localeCompare(b.dueOn));
}

const SAME_TIME_IN_DAYS = 10;

/** A bill that's on the list already gets its amount, instead of a twin. */
function amountOf(heard: Heard, amount: string): Reading | null {
  const { day, books } = heard;
  const bill = openBills(toPayFor(heard), heard).find(
    ({ dueOn }) => day === null || Math.abs(daysBetween(dueOn, day)) <= SAME_TIME_IN_DAYS,
  );
  if (!bill || oftenIn(heard.typed)) return null;
  return {
    kind: 'bill amount',
    title: listed(bill.title, dollars(amount)),
    about: sentences(
      sentence(placeName(bill.propertyId, books), t`due ${dayName(bill.dueOn, books.today)}`),
      t`It’s on your list already.`,
    ),
    save: t`Put in the amount`,
    done: t`${bill.title} is ${dollars(amount)} now.`,
    asks: [],
    where: null,
    spots: [],
    change: { as: 'bill amount', billId: bill.id, clusterId: bill.clusterId, amount, before: bill.amount },
  };
}

function billsOf(heard: Heard): Reading[] | null {
  const { amount, rest, tenants, isDone } = heard;
  if (tenants.length > 0 || (!isDone && amount === null)) return null;
  const matching = openBills(withoutPaid(rest), heard);
  // The same bill can be on the list for more than one month.
  const next = matching.filter(
    ({ title, propertyId }, i) =>
      matching.findIndex((one) => one.title === title && one.propertyId === propertyId) === i,
  );
  if (next.length === 0) return null;
  return [...next.map((bill) => paidBillOf(bill, heard)), ...(amount === null ? [] : [expenseOf(heard)])];
}

function paidBillOf(bill: Bill, heard: Heard): Reading {
  const { amount, picked, books } = heard;
  const { on, isAsked } = whenOf(heard);
  const known = amount ?? bill.amount;
  const paid = known ?? picked.amount ?? null;
  const place = placeName(bill.propertyId, books);
  return {
    kind: 'paid bill',
    title: paid === null ? t`${bill.title}, paid` : t`${bill.title}, ${dollars(paid)} paid`,
    about: sentences(
      sentence(place, on !== null && onDay(on, books.today)),
      bill.everyMonths !== null && t`The next one goes on your list.`,
    ),
    save: t`Put it in the books`,
    done: t`${bill.title} is in the books.`,
    asks: missing({ amount: known === null, day: isAsked }),
    where: null,
    spots: [],
    change:
      paid === null || on === null
        ? null
        : { as: 'paid bill', billId: bill.id, clusterId: bill.clusterId, paidOn: on, amount: paid },
  };
}

const placeName = (propertyId: string | null, { places }: Books): string =>
  propertyId === null
    ? t`Shared by all`
    : (places.find((place) => place.propertyId === propertyId)?.name ?? t`A rental`);

const OFTEN: [RegExp, EveryMonths][] = [
  [/\b(?:every|each|a|per) month\b(?! ago)|\bmonthly\b|每个?月/i, 1],
  [/\b(?:every|each|a|per) quarter\b(?! ago)|\bquarterly\b|\bevery (?:3|three) months\b|每季度?/i, 3],
  [/\bevery (?:6|six) months\b|\btwice a year\b|每半年/i, 6],
  [/\b(?:every|each|a|per) year\b(?! ago)|\byearly\b|\bannual(?:ly)?\b|每年/i, 12],
];
const AROUND_DUE =
  /\b(?:pay|pays|paying|got|received|will|promise[sd]?|coming|upcoming|needs? to|ha(?:ve|s) to|must|should|remember to|expect(?:s|ed|ing)?|next (?:week|month|year)|is|are|bill|due|on|by|for|of|the|every|each)\b|到期|要[付交]|账单/gi;

const oftenIn = (typed: string): [RegExp, EveryMonths] | undefined =>
  OFTEN.find(([pattern]) => pattern.test(typed));

/** What a bill is for, without the words around it. */
function toPayFor({ typed, rest }: Heard): string {
  const [often] = oftenIn(typed) ?? [];
  return (often ? rest.replace(often, ' ') : rest)
    .replace(new RegExp(LATER.source, 'gi'), ' ')
    .replace(AROUND_DUE, ' ')
    .replace(/[\s,;:]+/g, ' ')
    .trim();
}

/** The same name can be on another tax line in another group of rentals, or not be there at all. */
function purposeIn(names: ExpenseName[], purpose: Purpose | undefined): Purpose | null {
  if (!purpose || purpose.name === '') return purpose ?? null;
  const own = names.find(({ name }) => name === purpose.name);
  return own ? { name: own.name, category: own.category } : null;
}

function newBillOf(heard: Heard, amount: string): Reading {
  const { typed, day, books, picked } = heard;
  const dueOn = day ?? picked.on ?? null;
  const everyMonths = oftenIn(typed)?.[1] ?? null;
  const title = capitalize(toPayFor(heard)) || t`A bill`;
  const { where, isSure, spots } = whereOf(heard, false);
  const guessed = guessCategory(title);
  const names = books.names.filter(({ clusterId }) => where === null || clusterId === where.clusterId);
  const category = guessed ?? purposeIn(names, picked.purpose)?.category ?? null;
  return {
    kind: 'bill',
    title: listed(title, dollars(amount)),
    about: sentences(
      where ? t`A bill for ${placeName(where.propertyId, books)}.` : t`A bill.`,
      sentence(
        dueOn !== null && t`due ${dayName(dueOn, books.today)}`,
        everyMonths !== null && repeatWords(everyMonths),
      ),
    ),
    save: t`Add the bill`,
    done: t`${title} is on your list.`,
    asks: missing({ where: !isSure, purpose: guessed === null, day: day === null }),
    where,
    spots,
    change:
      where && category && dueOn ? { as: 'bill', where, title, category, amount, dueOn, everyMonths } : null,
  };
}

const SAYS =
  /^(?:(?:just\s+)?(?:says?|said|told (?:me|us)|reports?|reported|texted|called(?: about)?|wrote)\s*:?\s*(?:that\s+)?|has\s+(?=no\b|\d)|说[：:]?)/i;

/** Who said so. Nobody, when two people on the lease could have. */
function tellerIn(typed: string, leases: Lease[], where: Where | null): Tenant | undefined {
  const [lease, ...others] = leases.filter(
    ({ propertyId }) => leases.length === 1 || propertyId === where?.propertyId,
  );
  if (!lease || others.length > 0) return undefined;
  const each = lease.tenants.map((tenant) => ({ tenant, tenants: [tenant] }));
  const [said, ...more] = tenantsIn(typed, each).value;
  return more.length > 0 ? undefined : said?.tenant;
}

function repairsOf(heard: Heard): Reading[] {
  const { typed, rest, amount, tenants, books } = heard;
  if (!isBroken(typed)) return [];
  const title = capitalize(rest.replace(SAYS, '').trim());
  if (title === '') return [];
  const { where, isSure, spots } = whereOf(heard, true);
  const teller = SAYS.test(rest) ? tellerIn(typed, tenants, where) : undefined;
  const urgency = urgencyOf(typed);
  const unit = books.places
    .find(({ propertyId }) => propertyId === where?.propertyId)
    ?.units.find(({ id }) => id === where?.unitId);
  const place = where && [placeName(where.propertyId, books), unit && unitWords(unit.name)].filter(Boolean);
  return [
    {
      kind: 'repair',
      title,
      about: sentences(
        place ? t`A repair at ${place.join(t`, `)}.` : t`A repair.`,
        urgency === 'urgent' && t`It can’t wait, so its window stays lit until somebody is coming.`,
      ),
      save: t`Add the repair`,
      done: t`“${title}” is on your list.`,
      asks: isSure ? [] : ['where'],
      where,
      spots,
      change:
        where === null || where.propertyId === null
          ? null
          : {
              as: 'repair',
              propertyId: where.propertyId,
              unitId: where.unitId,
              title,
              job: jobIn(amount === null ? typed : rest),
              urgency,
              reportedBy: teller?.name ?? null,
              reportedContact: teller?.phone ?? teller?.email ?? null,
            },
    },
  ];
}

function expenseOf(heard: Heard, paidTo?: string): Reading {
  const { amount, rest, sides, paidFor, paidWith, picked, books } = heard;
  const { on, isAsked } = whenOf(heard);
  const { where, isSure, spots } = whereOf(heard, false);
  const isTheirs = ({ clusterId }: { clusterId: string }) => where === null || clusterId === where.clusterId;
  const past = books.past.filter(isTheirs);
  const names = books.names.filter(isTheirs);
  const deal = dealIn({ rest, sides }, past, names);
  const vendor = paidTo ?? deal.vendor;
  const what = capitalize(paidTo === undefined ? deal.what : paidFor);
  const start: Draft = {
    ...emptyDraft(on ?? '', where === null ? '' : (where.propertyId ?? SHARED)),
    looksLike: guessCategory(what) ?? guessCategory(vendor) ?? (isStore(vendor) ? 'supplies' : ''),
    description: [what, paidWith].filter(Boolean).join(t`, `),
    amount: amount ?? '',
  };
  const named = typeVendor(start, vendor, past);
  const said = deal.name === '' ? named : typeDraftName(named, deal.name, names, past);
  const asksPurpose = said.category === '';
  const purposePicked = asksPurpose ? purposeIn(names, picked.purpose) : null;
  const draft: Draft = purposePicked ? { ...said, ...purposePicked } : said;
  const purpose = draft.name || (draft.category === '' ? null : CATEGORIES[draft.category].label);
  const title = vendor || draft.name || what || t`An expense`;
  return {
    kind: 'expense',
    title: listed(title, dollars(amount ?? '0')),
    about: sentences(
      what !== title && sentence(what),
      sentence(
        purpose !== title && purpose,
        where && placeName(where.propertyId, books),
        on !== null && onDay(on, books.today),
      ),
    ),
    save: t`Add the expense`,
    done: t`${title}, ${dollars(amount ?? '0')}, is in the books.`,
    asks: missing({ where: !isSure, purpose: asksPurpose, day: isAsked }),
    where,
    spots,
    change:
      where !== null && draft.category !== '' && on !== null
        ? { as: 'expense', clusterId: where.clusterId, draft }
        : null,
    draft,
  };
}
