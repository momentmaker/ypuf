import type { CategoryId } from './categories.ts';
import { longDate, monthName } from './dates.ts';
import type { BuildingFact } from './depreciation.ts';
import { anyOf, listOf } from './format.ts';
import {
  contractorFormDue,
  contractorThreshold,
  DE_MINIMIS_CENTS,
  IRS_PAGES,
  type IrsPage,
  mileageRates,
} from './irs.ts';
import { dollars, fromCents } from './money.ts';
import type { Expense, PropertyKind } from './records.ts';
import { mayBeOther, smallTaxpayerLimit } from './repair-or-improvement.ts';
import { t } from './translate.ts';

export interface YearProperty {
  id: string;
  name: string;
  kind: PropertyKind;
  purchasedOn: string | null;
  /** What ypuf still has to know to work out the building's depreciation. */
  missing: BuildingFact[];
  /** What the building and its earlier improvements cost, without the land. */
  buildingCents: number | null;
}

export interface YearExpense {
  id: string;
  propertyId: string | null;
  spentOn: string;
  cents: number;
  category: CategoryId;
  vendor: string | null;
  name: string | null;
  description: string | null;
  hasReceipt: boolean;
  /** The owner said there is none. */
  noReceipt: boolean;
  isPartOfPayment: boolean;
}

/** Everything the year-end check looks at. */
export interface YearRecords {
  year: number;
  today: string;
  properties: YearProperty[];
  expenses: YearExpense[];
}

export type CheckKind =
  | 'no_insurance'
  | 'no_property_tax'
  | 'skipped_month'
  | 'whole_mortgage'
  | 'may_be_improvement'
  | 'may_be_repair'
  | 'no_receipt'
  | 'no_property'
  | 'contractor'
  | 'depreciation'
  | 'small_costs'
  | 'small_landlord'
  | 'mileage';

export interface YearEndCheck {
  /** The same as long as it's about the same. */
  id: string;
  /** The owner said that it's fine the way it is. */
  isAnswered: boolean;
  kind: CheckKind;
  propertyId: string | null;
  title: string;
  words: string;
  /** The one expense it is about, so the owner can answer right there. */
  expense: Pick<Expense, 'id' | 'spentOn' | 'amount' | 'category'> | null;
  /** Which expenses to look at. */
  look: { category?: CategoryId; vendor?: string; receipt?: 'missing' } | null;
  page: IrsPage | null;
}

const money = (cents: number) => dollars(fromCents(cents));
const total = (expenses: YearExpense[]) => expenses.reduce((sum, { cents }) => sum + cents, 0);
const countOf = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;
const wordsOf = ({ name, vendor, description }: YearExpense) =>
  [name, vendor, description].filter(Boolean).join(' ');
const titleOf = ({ name, description, vendor }: YearExpense) => name ?? description ?? vendor ?? t`Something`;

/** Before anybody had a chance to answer. */
type Unanswered = Omit<YearEndCheck, 'id' | 'isAnswered'>;

export interface YearFinding extends Unanswered {
  /** Everything that makes it this question and no other. */
  isAbout: string;
}

/** What one rule finds. */
type Found = Unanswered & {
  /** The expenses behind a title that only counts them, so an answer never covers one that came later. */
  counts?: YearExpense[];
};

const NOTHING = { expense: null, look: null, page: null };

interface AtProperty {
  property: YearProperty;
  expenses: YearExpense[];
  records: YearRecords;
}

function usualCosts({ property, expenses, records }: AtProperty): Found[] {
  const { id: propertyId, name } = property;
  const has = (category: CategoryId) => expenses.some((expense) => expense.category === category);
  const checks: Found[] = [];
  if (!has('taxes')) {
    checks.push({
      ...NOTHING,
      kind: 'no_property_tax',
      propertyId,
      title: t`${name}: no property tax in ${records.year}`,
      words: t`If it’s part of your mortgage payment, split that payment and the tax shows up here. If you pay it yourself, it counts in the year you pay.`,
    });
  }
  if (!has('insurance') && property.kind !== 'land') {
    checks.push({
      ...NOTHING,
      kind: 'no_insurance',
      propertyId,
      title: t`${name}: no insurance in ${records.year}`,
      words: t`It may be inside your mortgage payment, or paid once for several places.`,
    });
  }
  return checks;
}

const MONTHS_IN_YEAR = 12;
const FEWEST_MONTHS = 5;
const MOST_SKIPPED = 3;

const monthOf = (date: string) => Number(date.slice(5, 7)) - 1;

/** The months that should be in the books by now, counting from 0. The month that isn't over yet doesn't count. */
function monthsToExpect({ year, today }: YearRecords, purchasedOn: string | null): number[] {
  const thisYear = Number(today.slice(0, 4));
  const end = year < thisYear ? MONTHS_IN_YEAR : year === thisYear ? monthOf(today) : 0;
  const start = purchasedOn?.startsWith(String(year)) ? monthOf(purchasedOn) + 1 : 0;
  return Array.from({ length: Math.max(0, end - start) }, (_, i) => start + i);
}

function skippedMonths({ property, expenses, records }: AtProperty): Found[] {
  const expected = monthsToExpect(records, property.purchasedOn);
  const regular = expenses.filter(({ category }) => category !== 'improvement' && category !== 'principal');
  const groups = Map.groupBy(regular, (expense) =>
    (expense.name ?? expense.vendor ?? expense.category).toLowerCase(),
  );
  return [...groups.values()].flatMap((group) => {
    const [first] = group;
    const seen = new Set(group.map(({ spentOn }) => monthOf(spentOn)));
    const skipped = expected.filter((month) => !seen.has(month));
    const isMonthly = expected.length - skipped.length >= FEWEST_MONTHS && skipped.length <= MOST_SKIPPED;
    // Paid on January 31 and March 1, nothing is missing.
    if (!first || !isMonthly || skipped.length === 0 || group.length >= expected.length) return [];
    const what = first.name ?? first.vendor;
    if (!what) return [];
    const months = skipped.map(monthName);
    const when = anyOf(months);
    return {
      ...NOTHING,
      kind: 'skipped_month' as const,
      propertyId: property.id,
      title: t`${what} at ${property.name}: nothing in ${when}`,
      words: t`It’s there in the other months. Fine if there was no bill.`,
      look: first.vendor ? { vendor: first.vendor } : { category: first.category },
    };
  });
}

const SAME_AMOUNT_OFTEN = 3;

/** The interest part of a loan payment gets a little smaller every month, so equal amounts hold principal too. */
function wholeMortgage({ property, expenses }: AtProperty): Found[] {
  const whole = expenses.filter(
    ({ category, isPartOfPayment }) => category === 'mortgage_interest' && !isPartOfPayment,
  );
  const [same = []] = [...Map.groupBy(whole, ({ cents }) => cents).values()].filter(
    (group) => group.length >= SAME_AMOUNT_OFTEN,
  );
  const [first] = same;
  if (!first) return [];
  return [
    {
      ...NOTHING,
      kind: 'whole_mortgage',
      propertyId: property.id,
      title: t`${property.name}: is that only the interest?`,
      words: t`${countOf(same.length, 'payment')} of exactly ${money(first.cents)} are under mortgage interest. Interest usually shrinks a little every month. Your lender’s Form 1098 has the year’s interest, and splitting a payment puts the rest where it goes.`,
      look: { category: 'mortgage_interest' },
      page: IRS_PAGES.scheduleE,
    },
  ];
}

function otherSide({ property, expenses }: AtProperty): Found[] {
  return expenses.flatMap((expense) => {
    const { category, cents } = expense;
    const other = mayBeOther({ category, cents, words: wordsOf(expense) });
    if (other === null) return [];
    const isImprovement = other === 'improvement';
    return {
      kind: isImprovement ? ('may_be_improvement' as const) : ('may_be_repair' as const),
      propertyId: property.id,
      title: `${titleOf(expense)}, ${money(cents)}: ${isImprovement ? t`repair or improvement?` : t`improvement or repair?`}`,
      words: isImprovement
        ? t`It’s deducted all at once for ${property.name}. If it replaced a whole part or made the place better, it’s spread over years instead.`
        : t`It’s spread over years for ${property.name}. If it only fixed something, you could deduct it all this year.`,
      expense: { id: expense.id, spentOn: expense.spentOn, amount: fromCents(cents), category },
      look: { category },
      page: IRS_PAGES.repairs,
    };
  });
}

function depreciationFacts({ property }: AtProperty): Found[] {
  const words: Record<BuildingFact, string> = {
    price: t`what you paid`,
    land_share: t`how much of that was land`,
    date: t`the day it was first ready to rent`,
  };
  if (property.missing.length === 0) return [];
  const needs = property.missing.map((fact) => words[fact]);
  const list = listOf(needs);
  return [
    {
      ...NOTHING,
      kind: 'depreciation',
      propertyId: property.id,
      title: t`${property.name}: depreciation is still blank`,
      words: t`It’s often the biggest deduction a rental has. ypuf needs ${list}.`,
      page: IRS_PAGES.rentals,
    },
  ];
}

const WORK: CategoryId[] = ['repairs', 'cleaning_maintenance', 'improvement'];

function smallLandlord({ property, expenses }: AtProperty): Found[] {
  const hasImprovement = expenses.some(({ category, cents }) => category === 'improvement' && cents > 0);
  const limit = property.buildingCents === null ? null : smallTaxpayerLimit(property.buildingCents);
  const spent = total(expenses.filter(({ category }) => WORK.includes(category)));
  if (!hasImprovement || limit === null || spent > limit) return [];
  return [
    {
      ...NOTHING,
      kind: 'small_landlord',
      propertyId: property.id,
      title: t`${property.name}: you may be able to deduct the improvements now`,
      words: t`All the work on it comes to ${money(spent)}, under this building’s ${money(limit)} limit. Ask your tax preparer about the safe harbor election for small taxpayers.`,
      look: { category: 'improvement' },
      page: IRS_PAGES.repairs,
    },
  ];
}

function missingReceipts({ property, expenses }: AtProperty): Found[] {
  const without = expenses.filter(
    ({ category, cents, hasReceipt, noReceipt }) =>
      category === 'improvement' && cents > 0 && !hasReceipt && !noReceipt,
  );
  if (without.length === 0) return [];
  return [
    {
      ...NOTHING,
      kind: 'no_receipt',
      propertyId: property.id,
      title: t`${property.name}: ${countOf(without.length, 'improvement')} without a receipt`,
      counts: without,
      words: t`${money(total(without))} in all. You may need the receipts again years from now, when you sell.`,
      look: { category: 'improvement', receipt: 'missing' },
    },
  ];
}

function sharedCosts({ expenses }: YearRecords): Found[] {
  const shared = expenses.filter(({ propertyId }) => propertyId === null);
  if (shared.length === 0) return [];
  return [
    {
      ...NOTHING,
      kind: 'no_property',
      propertyId: null,
      title: t`${countOf(shared.length, 'expense')} shared by all, ${money(total(shared))}`,
      counts: shared,
      words: t`The form has a column for each property and none for shared costs. Pick a property for each, or split it between them.`,
    },
  ];
}

const PAID_FOR_WORK: CategoryId[] = [
  'repairs',
  'cleaning_maintenance',
  'improvement',
  'legal_professional',
  'management_fees',
  'commissions',
];

function contractors({ year, expenses }: YearRecords): Found[] {
  const paid = expenses.filter(({ vendor, category }) => vendor && PAID_FOR_WORK.includes(category));
  const threshold = contractorThreshold(year);
  return [...Map.groupBy(paid, ({ vendor }) => vendor?.trim().toLowerCase()).values()]
    .filter((group) => total(group) >= threshold)
    .toSorted((a, b) => total(b) - total(a))
    .map((group) => {
      const vendor = group[0]?.vendor ?? '';
      const isLegal = group.some(({ category }) => category === 'legal_professional');
      return {
        ...NOTHING,
        kind: 'contractor',
        propertyId: null,
        title: t`${vendor}: do they need a 1099?`,
        words: t`You paid them ${money(total(group))} for work. A landlord who runs rentals as a business sends Form 1099-NEC by ${longDate(contractorFormDue(year))} to anyone paid ${money(threshold).replace('.00', '')} or more for services. Corporations usually don’t get one${isLegal ? t`, but lawyers do` : ''}. What you paid by card or payment app, and what you bought in a store, doesn’t count.`,
        look: { vendor },
        page: IRS_PAGES.contractors,
      };
    });
}

function smallCosts({ expenses }: YearRecords): Found[] {
  const small = expenses.filter(
    ({ category, cents }) => category === 'improvement' && cents > 0 && cents <= DE_MINIMIS_CENTS,
  );
  if (small.length === 0) return [];
  return [
    {
      ...NOTHING,
      kind: 'small_costs',
      propertyId: null,
      title: t`${countOf(small.length, 'improvement')} of ${money(DE_MINIMIS_CENTS).replace('.00', '')} or less`,
      counts: small,
      words: t`${money(total(small))} in all. You can choose each year to deduct costs this small right away. Ask your tax preparer about the de minimis safe harbor election.`,
      look: { category: 'improvement' },
      page: IRS_PAGES.repairs,
    },
  ];
}

function mileage({ year, expenses }: YearRecords): Found[] {
  const rates = mileageRates(year);
  if (rates.length === 0 || expenses.length === 0) return [];
  if (expenses.some(({ category }) => category === 'auto_travel')) return [];
  const words = rates.map(({ to, centsPerMile }) =>
    to.endsWith('-12-31') ? t`${centsPerMile} cents` : t`${centsPerMile} cents until ${longDate(to)}`,
  );
  return [
    {
      ...NOTHING,
      kind: 'mileage',
      propertyId: null,
      title: t`No driving this year?`,
      words: t`Trips to look after your rentals can count. For ${year} the IRS rate per mile is ${words.join(', then ')}. Driving from home may not count unless you run the rentals from there.`,
      page: IRS_PAGES.mileage,
    },
  ];
}

const AT_EACH_PROPERTY = [
  depreciationFacts,
  usualCosts,
  wholeMortgage,
  otherSide,
  skippedMonths,
  missingReceipts,
  smallLandlord,
];
const FOR_THE_YEAR = [sharedCosts, contractors, smallCosts, mileage];

/** Things worth a second look before the year goes to a tax preparer. None of them has to be wrong. */
export function checkYear(records: YearRecords): YearFinding[] {
  const year = String(records.year);
  const expenses = records.expenses.filter(({ spentOn }) => spentOn.startsWith(year));
  const thisYear = { ...records, expenses };
  const owned = records.properties.filter(
    ({ purchasedOn }) => purchasedOn === null || purchasedOn.slice(0, 4) <= year,
  );
  const found = [
    ...owned.flatMap((property) => {
      const here = expenses.filter(({ propertyId }) => propertyId === property.id);
      return AT_EACH_PROPERTY.flatMap((check) => check({ property, expenses: here, records: thisYear }));
    }),
    ...FOR_THE_YEAR.flatMap((check) => check(thisYear)),
  ];
  return found.map(({ counts = [], ...one }) => {
    const { kind, propertyId, expense, title } = one;
    return {
      ...one,
      isAbout: JSON.stringify([kind, propertyId, expense?.id, title, counts.map(({ id }) => id)]),
    };
  });
}
