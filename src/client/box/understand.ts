import type { EveryMonths } from '../../shared/bills.ts';
import { repeatWords } from '../../shared/bills.ts';
import { placeWords, unitWords } from '../../shared/buildings.ts';
import { CATEGORIES, type CategoryId } from '../../shared/categories.ts';
import { daysAfter } from '../../shared/dates.ts';
import { guessCategory } from '../../shared/expense-words.ts';
import { capitalize, dayName, longDay } from '../../shared/format.ts';
import { dollars, fromCents, toCents } from '../../shared/money.ts';
import type { Bill, Lease } from '../../shared/records.ts';
import type { JobId, Urgency } from '../../shared/repairs.ts';
import { t } from '../../shared/translate.ts';
import { type Draft, emptyDraft, SHARED, typeDraftName, typeVendor } from '../draft.ts';
import { namesOf } from '../rent.ts';
import { dealIn } from './deal.ts';
import { type Books, type Heard, hear, livingAt, type Picked, type Where, whereOf } from './heard.ts';
import { tenantsIn } from './named.ts';
import {
  DONE,
  isBroken,
  isMoving,
  isStore,
  jobIn,
  LATE_FEE_PAID,
  NOT_SPENT,
  PAID,
  SURELY_PAID,
  urgencyOf,
  WILL_MOVE,
  withoutPaid,
} from './vocabulary.ts';

export type Asks = 'where' | 'purpose' | 'amount' | 'day';

export type Change =
  | { as: 'rent'; leaseId: string; paidOn: string; amount: string; note: string | null }
  /** `before` is the day that was planned, for when somebody takes it back. */
  | { as: 'moved out'; leaseId: string; movedOutOn: string; before: string | null }
  | { as: 'paid bill'; billId: string; clusterId: string; paidOn: string; amount: string }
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

const MOST_READINGS = 3;

/** The best guess first. Empty when it's nothing that ypuf could write down, so it's something to look for. */
export function understand(typed: string, books: Books, picked: Picked = {}): Reading[] {
  const heard = hear(typed, books, picked);
  if (heard.typed === '' || isElsewhere(heard)) return [];
  const { amount, tenants } = heard;
  const moves = movesOf(heard);
  if (moves) return [...moves, ...repairsOf(heard)].slice(0, MOST_READINGS);
  if (amount !== null && isToPay(heard)) {
    // "Marcus pays 1450 next Friday" is nothing yet.
    return tenants.length > 0 && PAID.test(typed) ? [] : [newBillOf(heard, amount)];
  }
  return (
    billsOf(heard) ??
    rentsOf(heard) ??
    (amount === null ? repairsOf(heard) : [expenseOf(heard), ...repairsOf(heard)])
  ).slice(0, MOST_READINGS);
}

/** Something that nobody paid yet, or that comes again and again. */
const isToPay = ({ typed, day, isDue, books }: Heard): boolean =>
  isDue ||
  (day !== null && day > books.today) ||
  (!DONE.test(typed) && OFTEN.some(([often]) => often.test(typed)));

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

function movesOf(heard: Heard): Reading[] | null {
  const { typed, rest, amount, books, picked, day } = heard;
  if (amount !== null || !isMoving(typed, rest)) return null;
  const leaving = (heard.tenants.length > 0 ? heard.tenants : livingAt(heard)).filter(
    ({ leftOn }) => leftOn === null || leftOn > books.today,
  );
  if (leaving.length === 0) return null;
  const isToCome = WILL_MOVE.test(typed);
  const on = day ?? (isToCome ? (picked.on ?? null) : books.today);
  return leaving.map((lease): Reading => {
    const names = namesOf(lease.tenants);
    const hasLeft = on !== null && on <= books.today;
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
      asks: day === null && isToCome ? ['day'] : [],
      where: null,
      spots: [],
      change:
        on === null ? null : { as: 'moved out', leaseId: lease.id, movedOutOn: on, before: lease.movedOutOn },
    };
  });
}

/** Small words around who paid and how much. What's left without them says that it was for something else. */
const AROUND_RENT =
  /\b(?:paid|pays?|sent|gave|got|received|rent|the|for|from|his|her|their|in|full|of|me|us|we|i|is|has|just|january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec|early|deposited|transferred|came|come|arrived|was|already|all|today|it|this|that|month|on|time|late|fee|finally|and)\b|[付交]了?|收到了?|房租|租金|[给我的了]|[\s\d,.;:!’'-]/gi;
const isOnlyRent = (rest: string): boolean => rest.replace(AROUND_RENT, '') === '';
/** "Paid Marcus 50" is the other way around. */
const OWNER_PAID =
  /^(?:(?:i|we|just)\s+)*(?:paid|pay|gave|sent|refunded|reimbursed)\s+(\S+(?:\s+\S+)?)|^付给\s*(\S+)/i;

function rentsOf(heard: Heard): Reading[] | null {
  const { typed, amount, rest, tenants, books } = heard;
  const saysPaid = PAID.test(typed);
  if (amount === null && !SURELY_PAID.test(typed) && !OWNER_PAID.test(typed)) return null;
  if (tenants.length === 0) {
    const renters = saysPaid && isOnlyRent(rest) && !OWNER_PAID.test(typed) ? livingAt(heard) : [];
    return renters.length === 0 ? null : renters.map((lease) => rentOf(lease, heard));
  }
  const rents = tenants.map((lease) => rentOf(lease, heard));
  const [, one, other] = OWNER_PAID.exec(typed) ?? [];
  const paidTo = tenantsIn(one ?? other ?? '', books.leases).value.length > 0;
  // The other way around, and nobody knows how much.
  if (paidTo && amount === null) return [];
  if (paidTo) return [expenseOf(heard, namesOf(tenants[0]?.tenants ?? [])), ...rents];
  if (isOnlyRent(rest) || amount === null)
    return isOnlyRent(rest) && (saysPaid || amount !== null) ? rents : null;
  return saysPaid ? [...rents, expenseOf(heard)] : [expenseOf(heard), ...rents];
}

function rentOf(lease: Lease, { amount, day, paidWith, books: { today } }: Heard): Reading {
  const open = toCents(lease.balance);
  const paid = amount ?? (open > 0 ? lease.balance : lease.rent);
  const left = open - toCents(paid);
  const paidOn = day ?? today;
  const names = namesOf(lease.tenants);
  return {
    kind: 'rent',
    title: t`Rent from ${names}, ${dollars(paid)}`,
    about: sentences(
      sentence(placeWords(lease.place), onDay(paidOn, today), paidWith),
      left > 0
        ? t`${dollars(fromCents(left))} stays open.`
        : left === 0
          ? t`Then nothing is open.`
          : t`Then they’re ${dollars(fromCents(-left))} ahead.`,
    ),
    save: t`Put it in the books`,
    done: t`${dollars(paid)} from ${names} is in the books.`,
    asks: [],
    where: null,
    spots: [],
    change: { as: 'rent', leaseId: lease.id, paidOn, amount: paid, note: paidWith },
  };
}

/** Words that say nothing about which bill it is. */
const AROUND_BILLS = new Set(
  'bill bills payment payments paid pay due dues care monthly yearly property the a for of my our to at'.split(
    ' ',
  ),
);
const wordsIn = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

function billsOf(heard: Heard): Reading[] | null {
  const { typed, amount, rest, tenants, spots, books } = heard;
  if (tenants.length > 0 || (!PAID.test(typed) && amount === null)) return null;
  const said = wordsIn(withoutPaid(rest)).filter((word) => !AROUND_BILLS.has(word));
  const isThere = ({ propertyId }: Bill) =>
    spots.length === 0 || propertyId === null || spots.some((spot) => spot.propertyId === propertyId);
  const matching = books.bills
    .filter((bill) => bill.expenseId === null && isThere(bill))
    .filter((bill) => {
      const own = wordsIn(`${bill.title} ${bill.vendor ?? ''}`).filter((word) => !AROUND_BILLS.has(word));
      return said.length > 0 && said.every((word) => own.includes(word));
    })
    .toSorted((a, b) => a.dueOn.localeCompare(b.dueOn));
  // The same bill can be on the list for more than one month.
  const next = matching.filter(
    ({ title, propertyId }, i) =>
      matching.findIndex((one) => one.title === title && one.propertyId === propertyId) === i,
  );
  if (next.length === 0) return null;
  return [...next.map((bill) => paidBillOf(bill, heard)), ...(amount === null ? [] : [expenseOf(heard)])];
}

function paidBillOf(bill: Bill, { amount, day, picked, books }: Heard): Reading {
  const known = amount ?? bill.amount;
  const paid = known ?? picked.amount ?? null;
  const paidOn = day ?? books.today;
  const place = placeName(bill.propertyId, books);
  return {
    kind: 'paid bill',
    title: paid === null ? t`${bill.title}, paid` : t`${bill.title}, ${dollars(paid)} paid`,
    about: sentences(
      sentence(place, onDay(paidOn, books.today)),
      bill.everyMonths !== null && t`The next one goes on your list.`,
    ),
    save: t`Put it in the books`,
    done: t`${bill.title} is in the books.`,
    asks: known === null ? ['amount'] : [],
    where: null,
    spots: [],
    change:
      paid === null
        ? null
        : { as: 'paid bill', billId: bill.id, clusterId: bill.clusterId, paidOn, amount: paid },
  };
}

const placeName = (propertyId: string | null, { places }: Books): string =>
  propertyId === null
    ? t`Shared by all`
    : (places.find((place) => place.propertyId === propertyId)?.name ?? t`A rental`);

const OFTEN: [RegExp, EveryMonths][] = [
  [/\b(?:every|each|a|per) month\b|\bmonthly\b|每个?月/i, 1],
  [/\b(?:every|each|a|per) quarter\b|\bquarterly\b|\bevery (?:3|three) months\b|每季度?/i, 3],
  [/\bevery (?:6|six) months\b|\btwice a year\b|每半年/i, 6],
  [/\b(?:every|each|a|per) year\b|\byearly\b|\bannual(?:ly)?\b|每年/i, 12],
];
const AROUND_DUE = /\b(?:pay|paying|is|are|bill|due|on|by|for|of|the|every|each)\b|到期|要[付交]|账单/gi;

function newBillOf(heard: Heard, amount: string): Reading {
  const { typed, day, rest, books, picked } = heard;
  const dueOn = day ?? picked.on ?? null;
  const [often, everyMonths] = OFTEN.find(([pattern]) => pattern.test(typed)) ?? [null, null];
  const about = (often ? rest.replace(often, ' ') : rest).replace(AROUND_DUE, ' ').replace(/[\s,;:]+/g, ' ');
  const title = capitalize(about.trim()) || t`A bill`;
  const { where, isSure, spots } = whereOf(heard, false);
  const guessed = guessCategory(title);
  const category = guessed ?? picked.purpose?.category ?? null;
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

const MOVED_AND = /^.*?\b(?:moved|moving) out\b\s*(?:,|and)?\s*/i;
const SAYS =
  /^(?:(?:just\s+)?(?:says?|said|told (?:me|us)|reports?|reported|texted|called(?: about)?|wrote)\s*:?\s*(?:that\s+)?|说[：:]?)/i;

function repairsOf(heard: Heard): Reading[] {
  const { typed, rest, amount, tenants, books } = heard;
  if (!isBroken(typed)) return [];
  const title = capitalize(rest.replace(MOVED_AND, '').replace(SAYS, '').trim());
  if (title === '') return [];
  const { where, isSure, spots } = whereOf(heard, true);
  const [lease] = tenants;
  const teller = SAYS.test(rest) ? lease?.tenants[0] : undefined;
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
              job: amount === null ? jobIn(typed) : jobIn(rest),
              urgency,
              reportedBy: teller?.name ?? null,
              reportedContact: teller?.phone ?? teller?.email ?? null,
            },
    },
  ];
}

function expenseOf(heard: Heard, paidTo?: string): Reading {
  const { amount, day, rest, sides, paidWith, picked, books } = heard;
  const { where, isSure, spots } = whereOf(heard, false);
  const isTheirs = ({ clusterId }: { clusterId: string }) => where === null || clusterId === where.clusterId;
  const past = books.past.filter(isTheirs);
  const names = books.names.filter(isTheirs);
  const deal = dealIn({ rest, sides }, past, names);
  const vendor = paidTo ?? deal.vendor;
  const what = capitalize(paidTo === undefined ? deal.what : deal.what || deal.vendor);
  const spentOn = day ?? books.today;
  const start: Draft = {
    ...emptyDraft(spentOn, where === null ? '' : (where.propertyId ?? SHARED)),
    looksLike: guessCategory(what) ?? guessCategory(vendor) ?? (isStore(vendor) ? 'supplies' : ''),
    description: [what, paidWith].filter(Boolean).join(t`, `),
    amount: amount ?? '',
  };
  const named = typeVendor(start, vendor, past);
  const said = deal.name === '' ? named : typeDraftName(named, deal.name, names, past);
  const asksPurpose = said.category === '';
  const draft: Draft = asksPurpose && picked.purpose ? { ...said, ...picked.purpose } : said;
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
        onDay(spentOn, books.today),
      ),
    ),
    save: t`Add the expense`,
    done: t`${title}, ${dollars(amount ?? '0')}, is in the books.`,
    asks: missing({ where: !isSure, purpose: asksPurpose }),
    where,
    spots,
    change:
      where !== null && draft.category !== '' ? { as: 'expense', clusterId: where.clusterId, draft } : null,
    draft,
  };
}
