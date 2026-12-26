import type { CategoryId } from '../../shared/categories.ts';
import { daysAfter } from '../../shared/dates.ts';
import type { AssetKind } from '../../shared/depreciation.ts';
import { fromCents } from '../../shared/money.ts';
import type { BankLineList } from '../../shared/records.ts';
import {
  dueDayAgo,
  type Homes,
  LATE_DAYS,
  type Leases,
  MARCUS_PAID_AFTER,
  marcusWasLate,
  PAID_DAYS,
  TOM_LEFT_DAYS_AGO,
} from './homes.ts';
import type { Do, Stage } from './stage.ts';

type Home = keyof Homes['properties'];

interface Spent {
  daysAgo: number;
  home: Home | null;
  amount: string;
  category: CategoryId;
  /** The owner's own word for it. */
  name?: string;
  vendor: string;
  what: string;
  depreciatesAs?: AssetKind;
}

interface BankLine {
  postedOn: string;
  description: string;
  amount: string;
}

interface AnsweredLine extends BankLine {
  answer: Record<string, unknown>;
}

/** The payment stays the same every month, while more and more of it pays down the loan. */
const LOANS: {
  home: Home;
  day: number;
  payment: number;
  interest: number;
  shrinksBy: number;
  bank: string;
}[] = [
  {
    home: 'oakline',
    day: 5,
    payment: 1074_55,
    interest: 677_40,
    shrinksBy: 1_45,
    bank: 'Pecan Valley Bank',
  },
  {
    home: 'fourth',
    day: 5,
    payment: 2419_25,
    interest: 1484_75,
    shrinksBy: 3_95,
    bank: 'Pecan Valley Bank',
  },
];

interface Monthly extends Omit<Spent, 'daysAgo' | 'amount'> {
  day: number;
  cents: number;
}

const MONTHLY: Monthly[] = [
  {
    // Nobody split this loan yet. The year-end check notices.
    home: 'cedar',
    day: 8,
    cents: 1112_60,
    category: 'mortgage_interest',
    name: 'Mortgage',
    vendor: 'Hill Country Credit Union',
    what: 'Townhouse loan',
  },
  {
    home: 'oakline',
    day: 12,
    cents: 95_00,
    category: 'cleaning_maintenance',
    name: 'Yard guy',
    vendor: 'Green Thumb Lawn Care',
    what: 'Mowing',
  },
  {
    home: 'fourth',
    day: 13,
    cents: 120_00,
    category: 'cleaning_maintenance',
    name: 'Yard guy',
    vendor: 'Green Thumb Lawn Care',
    what: 'Mowing',
  },
  {
    home: 'fourth',
    day: 18,
    cents: 186_30,
    category: 'utilities',
    name: 'Water and trash',
    vendor: 'City utilities',
    what: 'Water and trash, all units',
  },
];

/** The yard at Fourth Street has no bill for this month, counted back from now. */
const SKIPPED_MONTHS_AGO = 4;

const NOW_AND_THEN: Spent[] = [
  {
    // The bills above all come before the 19th, so this week would be empty at the end of a month.
    daysAgo: 5,
    home: 'cedar',
    amount: '89.00',
    category: 'cleaning_maintenance',
    vendor: 'Clear Vents',
    what: 'Cleaned the dryer vent',
  },
  {
    daysAgo: 61,
    home: 'cedar',
    amount: '1149.00',
    category: 'improvement',
    vendor: 'Capital Appliance',
    what: 'New refrigerator',
    depreciatesAs: 'five_year',
  },
  {
    // It counts as a repair for now. A new roof usually isn't one, and the year-end check asks.
    daysAgo: 203,
    home: 'fourth',
    amount: '5400.00',
    category: 'repairs',
    vendor: 'Longhorn Roofing',
    what: 'New roof over the porch',
  },
  {
    daysAgo: 24,
    home: 'fourth',
    amount: '61.27',
    category: 'supplies',
    vendor: 'Pecan Hardware',
    what: 'Smoke alarms and batteries',
  },
  {
    daysAgo: 33,
    home: 'cedar',
    amount: '285.00',
    category: 'other',
    name: 'HOA dues',
    vendor: 'Cedar Bend HOA',
    what: 'HOA dues',
  },
  {
    daysAgo: 52,
    home: 'oakline',
    amount: '148.00',
    category: 'cleaning_maintenance',
    name: 'Pest guy',
    vendor: 'Lone Star Pest',
    what: 'Ants, inside and out',
  },
  {
    daysAgo: 71,
    home: null,
    amount: '96.00',
    category: 'management_fees',
    vendor: 'Paperless Office',
    what: 'Software for the rentals',
  },
  {
    daysAgo: 88,
    home: 'fourth',
    amount: '1240.00',
    category: 'insurance',
    name: 'Insurance',
    vendor: 'Bluebonnet Mutual',
    what: 'Flood policy',
  },
  {
    daysAgo: 101,
    home: 'cedar',
    amount: '1386.00',
    category: 'insurance',
    name: 'Insurance',
    vendor: 'Bluebonnet Mutual',
    what: 'Landlord policy',
  },
  {
    daysAgo: 124,
    home: 'cedar',
    amount: '285.00',
    category: 'other',
    name: 'HOA dues',
    vendor: 'Cedar Bend HOA',
    what: 'HOA dues',
  },
  {
    daysAgo: 139,
    home: 'oakline',
    amount: '7850.00',
    category: 'improvement',
    vendor: 'Hill Country Air',
    what: 'New AC',
  },
  {
    daysAgo: 166,
    home: 'fourth',
    amount: '412.60',
    category: 'repairs',
    vendor: 'Pecan Hardware',
    what: 'Fence boards and posts',
  },
  {
    daysAgo: 187,
    home: 'fourth',
    amount: '3960.00',
    category: 'insurance',
    name: 'Insurance',
    vendor: 'Bluebonnet Mutual',
    what: 'Landlord policy',
  },
  {
    daysAgo: 214,
    home: 'cedar',
    amount: '285.00',
    category: 'other',
    name: 'HOA dues',
    vendor: 'Cedar Bend HOA',
    what: 'HOA dues',
  },
  {
    daysAgo: 243,
    home: 'oakline',
    amount: '38.52',
    category: 'auto_travel',
    vendor: 'Mileage',
    what: 'Trips to meet the roofer',
  },
  {
    daysAgo: 262,
    home: null,
    amount: '475.00',
    category: 'legal_professional',
    name: 'Accountant',
    vendor: 'Ortega Tax & Books',
    what: 'Tax return, Schedule E',
  },
  {
    daysAgo: 281,
    home: 'oakline',
    amount: '640.00',
    category: 'repairs',
    vendor: 'Longhorn Roofing',
    what: 'Roof leak over the hall',
  },
  {
    daysAgo: 305,
    home: 'cedar',
    amount: '285.00',
    category: 'other',
    name: 'HOA dues',
    vendor: 'Cedar Bend HOA',
    what: 'HOA dues',
  },
  {
    daysAgo: 321,
    home: 'fourth',
    amount: '14310.55',
    category: 'taxes',
    name: 'Property tax',
    vendor: 'Williamson County',
    what: 'Property tax',
  },
  {
    daysAgo: 322,
    home: 'cedar',
    amount: '6884.20',
    category: 'taxes',
    name: 'Property tax',
    vendor: 'Williamson County',
    what: 'Property tax',
  },
  {
    daysAgo: 323,
    home: 'oakline',
    amount: '9127.85',
    category: 'taxes',
    name: 'Property tax',
    vendor: 'Travis County',
    what: 'Property tax',
  },
  {
    daysAgo: 338,
    home: 'oakline',
    amount: '2145.00',
    category: 'insurance',
    name: 'Insurance',
    vendor: 'Bluebonnet Mutual',
    what: 'Landlord policy',
  },
];

/** This week's lines, still waiting for the visitor. ypuf is sure about some of them. */
const STILL_OPEN: { daysAgo: number; description: string; amount: string }[] = [
  { daysAgo: 1, description: 'ZELLE FROM PRIYA SHAH REF 40418', amount: '745.00' },
  { daysAgo: 2, description: 'PECAN HARDWARE #12 ROUND ROCK TX', amount: '-64.18' },
  { daysAgo: 3, description: 'CITY UTILITIES', amount: '-171.85' },
  { daysAgo: 4, description: 'CORNER GROCERY AUSTIN TX', amount: '-88.40' },
  { daysAgo: 6, description: 'BLUEBONNET PLUMBING LLC', amount: '-185.00' },
];

/** Until when the AI has already sorted the statement. */
const SORTED_DAYS_AGO = 8;
const MOST_AT_ONCE = 200;

/** A tax return needs the whole year before, so that is here until it's due. After that, twelve months are plenty. */
export function firstDayOfBooks(today: string): string {
  const [year, month] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
  return month <= 4 ? `${year - 1}-01-01` : `${year - 1}-${today.slice(5, 7)}-01`;
}

function monthsBetween(first: string, last: string): string[] {
  const months: string[] = [];
  let month = first.slice(0, 7);
  while (month <= last.slice(0, 7)) {
    months.push(month);
    month = daysAfter(`${month}-28`, 4).slice(0, 7);
  }
  return months;
}

const dateIn = (month: string, dayOfMonth: number) => `${month}-${String(dayOfMonth).padStart(2, '0')}`;

function rentLines(leases: Leases, months: string[], day: (days: number) => string): AnsweredLine[] {
  const payers: { lease: keyof Leases; name: string; amount: string; dueDay: number; until: string }[] = [
    { lease: 'dana', name: 'DANA RUIZ', amount: '2350.00', dueDay: 1, until: day(0) },
    { lease: 'tom', name: 'TOM OKAFOR', amount: '1450.00', dueDay: 1, until: day(-TOM_LEFT_DAYS_AGO) },
    ...(['elena', 'grace'] as const).map((lease) => ({
      lease,
      name: { elena: 'ELENA CRUZ', grace: 'GRACE LINDGREN' }[lease],
      amount: { elena: '1475.00', grace: '2195.00' }[lease],
      dueDay: dueDayAgo(day, PAID_DAYS[lease]),
      until: day(0),
    })),
    ...(['marcus', 'priya'] as const).map((lease) => ({
      lease,
      name: { marcus: 'MARCUS BELL', priya: 'PRIYA SHAH' }[lease],
      amount: { marcus: '1450.00', priya: '1495.00' }[lease],
      dueDay: dueDayAgo(day, LATE_DAYS[lease]),
      until: day(-LATE_DAYS[lease] - 5),
    })),
  ];
  const whole = payers.flatMap(({ lease, name, amount, dueDay, until }) =>
    months
      .map((month) => dateIn(month, dueDay))
      .filter((due) => due < until)
      .map((due, i) => ({
        postedOn: daysAfter(due, lease === 'marcus' && due === marcusWasLate(day) ? MARCUS_PAID_AFTER : 1),
        description: `ZELLE FROM ${name} REF ${40100 + i}`,
        amount,
        answer: { as: 'rent', leaseId: leases[lease] },
      })),
  );
  const half = {
    postedOn: day(-LATE_DAYS.priya + 2),
    description: 'ZELLE FROM PRIYA SHAH REF 40390',
    amount: '750.00',
    answer: { as: 'rent', leaseId: leases.priya },
  };
  return [...whole, half];
}

function spendingLines(homes: Homes, months: string[], day: (days: number) => string): AnsweredLine[] {
  const line = (postedOn: string, cost: string, spent: Omit<Spent, 'daysAgo' | 'amount'>): AnsweredLine => {
    const { home, what, ...rest } = spent;
    return {
      postedOn,
      description: spent.vendor.toUpperCase(),
      amount: `-${cost}`,
      answer: { as: 'expense', propertyId: home && homes.properties[home], description: what, ...rest },
    };
  };
  const loans = LOANS.flatMap(({ home, day: dayOfMonth, payment, interest, shrinksBy, bank }) =>
    months.map((month, i) => {
      const interestNow = interest - i * shrinksBy;
      return {
        postedOn: dateIn(month, dayOfMonth),
        description: bank.toUpperCase(),
        amount: fromCents(-payment),
        answer: {
          as: 'payment',
          propertyId: homes.properties[home],
          vendor: bank,
          parts: [
            { amount: fromCents(interestNow), category: 'mortgage_interest', name: 'Mortgage' },
            { amount: fromCents(payment - interestNow), category: 'principal', name: 'Loan principal' },
          ],
        },
      };
    }),
  );
  const skipped = months.at(-1 - SKIPPED_MONTHS_AGO);
  const monthly = MONTHLY.flatMap(({ day: dayOfMonth, cents, ...spent }) =>
    months
      .filter((month) => !(month === skipped && spent.home === 'fourth' && spent.name === 'Yard guy'))
      .map((month, i) => {
        const drift = spent.category === 'utilities' ? ((i * 37) % 41) * 100 : 0;
        return line(dateIn(month, dayOfMonth), fromCents(cents + drift), spent);
      }),
  );
  const others = NOW_AND_THEN.map(({ daysAgo, amount, ...spent }) => line(day(-daysAgo), amount, spent));
  return [...loans, ...monthly, ...others];
}

/** Everything the bank saw, brought in as statements and sorted the way an owner would, or their AI. */
export async function sortTheBank(stage: Stage, homes: Homes, leases: Leases): Promise<void> {
  const { clusterId, day, landlord, agent } = stage;
  const first = firstDayOfBooks(day(0));
  const months = monthsBetween(first, day(0));
  const known = [...rentLines(leases, months, day), ...spendingLines(homes, months, day)].filter(
    ({ postedOn }) => postedOn >= first && postedOn < day(0),
  );
  const isOlder = ({ postedOn }: BankLine) => postedOn <= day(-SORTED_DAYS_AGO);
  const recent = known.filter((line) => !isOlder(line));
  await bringIn(agent(SORTED_DAYS_AGO), clusterId, known.filter(isOlder));
  if (recent.length > 0) await bringIn(landlord(), clusterId, recent);
  await landlord()('import_bank_lines', {
    clusterId,
    lines: STILL_OPEN.map(({ daysAgo, ...line }) => ({ postedOn: day(-daysAgo), ...line })),
  });
}

async function bringIn(act: Do, clusterId: string, lines: AnsweredLine[]): Promise<void> {
  await act('import_bank_lines', { clusterId, lines: lines.map(({ answer: _, ...line }) => line) });
  const { lines: open } = await act<BankLineList>('list_bank_lines', { clusterId, limit: 500 });
  const keyOf = ({ postedOn, description, amount }: BankLine) => [postedOn, description, amount].join(' ');
  const answers = new Map(lines.map((line) => [keyOf(line), line.answer]));
  const decisions = open.map((line) => ({ lineId: line.id, ...answers.get(keyOf(line)) }));
  for (let i = 0; i < decisions.length; i += MOST_AT_ONCE) {
    await act('settle_bank_lines', { clusterId, decisions: decisions.slice(i, i + MOST_AT_ONCE) });
  }
}
