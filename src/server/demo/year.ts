import type { CategoryId } from '../../shared/categories.ts';
import { daysAfter } from '../../shared/dates.ts';
import { fromCents } from '../../shared/money.ts';
import type { BankLineList } from '../../shared/records.ts';
import { type Homes, LATE_DAYS, type Leases, TOM_LEFT_DAYS_AGO } from './homes.ts';
import type { Do, Stage } from './stage.ts';

type Home = keyof Homes['properties'];

interface Spent {
  daysAgo: number;
  home: Home | null;
  amount: string;
  category: CategoryId;
  vendor: string;
  what: string;
}

interface BankLine {
  postedOn: string;
  description: string;
  amount: string;
}

interface AnsweredLine extends BankLine {
  answer: Record<string, unknown>;
}

/** Money that goes out every month. Interest shrinks a little as the loans are paid down. */
const MONTHLY: {
  home: Home;
  day: number;
  cents: number;
  shrinksBy: number;
  category: CategoryId;
  vendor: string;
  what: string;
}[] = [
  {
    home: 'oakline',
    day: 5,
    cents: 1012_40,
    shrinksBy: 2_15,
    category: 'mortgage_interest',
    vendor: 'Pecan Valley Bank',
    what: 'Mortgage interest',
  },
  {
    home: 'fourth',
    day: 5,
    cents: 2284_75,
    shrinksBy: 4_80,
    category: 'mortgage_interest',
    vendor: 'Pecan Valley Bank',
    what: 'Mortgage interest',
  },
  {
    home: 'cedar',
    day: 8,
    cents: 988_10,
    shrinksBy: 1_95,
    category: 'mortgage_interest',
    vendor: 'Hill Country Credit Union',
    what: 'Mortgage interest',
  },
  {
    home: 'oakline',
    day: 12,
    cents: 95_00,
    shrinksBy: 0,
    category: 'cleaning_maintenance',
    vendor: 'Green Thumb Lawn Care',
    what: 'Yard',
  },
  {
    home: 'fourth',
    day: 12,
    cents: 120_00,
    shrinksBy: 0,
    category: 'cleaning_maintenance',
    vendor: 'Green Thumb Lawn Care',
    what: 'Yard',
  },
  {
    home: 'fourth',
    day: 18,
    cents: 186_30,
    shrinksBy: 0,
    category: 'utilities',
    vendor: 'City utilities',
    what: 'Water and trash for the building',
  },
];

const NOW_AND_THEN: Spent[] = [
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
    vendor: 'Cedar Bend HOA',
    what: 'HOA dues',
  },
  {
    daysAgo: 52,
    home: 'oakline',
    amount: '148.00',
    category: 'cleaning_maintenance',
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
    vendor: 'Bluebonnet Mutual',
    what: 'Flood policy',
  },
  {
    daysAgo: 101,
    home: 'cedar',
    amount: '1386.00',
    category: 'insurance',
    vendor: 'Bluebonnet Mutual',
    what: 'Landlord policy',
  },
  {
    daysAgo: 124,
    home: 'cedar',
    amount: '285.00',
    category: 'other',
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
    vendor: 'Bluebonnet Mutual',
    what: 'Landlord policy',
  },
  {
    daysAgo: 214,
    home: 'cedar',
    amount: '285.00',
    category: 'other',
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
    vendor: 'Cedar Bend HOA',
    what: 'HOA dues',
  },
  {
    daysAgo: 321,
    home: 'fourth',
    amount: '14310.55',
    category: 'taxes',
    vendor: 'Williamson County',
    what: 'Property tax',
  },
  {
    daysAgo: 322,
    home: 'cedar',
    amount: '6884.20',
    category: 'taxes',
    vendor: 'Williamson County',
    what: 'Property tax',
  },
  {
    daysAgo: 323,
    home: 'oakline',
    amount: '9127.85',
    category: 'taxes',
    vendor: 'Travis County',
    what: 'Property tax',
  },
  {
    daysAgo: 338,
    home: 'oakline',
    amount: '2145.00',
    category: 'insurance',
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
    { lease: 'grace', name: 'GRACE LINDGREN', amount: '2195.00', dueDay: 1, until: day(0) },
    { lease: 'elena', name: 'ELENA CRUZ', amount: '1475.00', dueDay: 1, until: day(0) },
    { lease: 'tom', name: 'TOM OKAFOR', amount: '1450.00', dueDay: 1, until: day(-TOM_LEFT_DAYS_AGO) },
    ...(['marcus', 'priya'] as const).map((lease) => ({
      lease,
      name: { marcus: 'MARCUS BELL', priya: 'PRIYA SHAH' }[lease],
      amount: { marcus: '1450.00', priya: '1495.00' }[lease],
      dueDay: Math.min(28, Number(day(-LATE_DAYS[lease]).slice(8))),
      until: day(-LATE_DAYS[lease] - 5),
    })),
  ];
  const whole = payers.flatMap(({ lease, name, amount, dueDay, until }) =>
    months
      .map((month) => dateIn(month, dueDay))
      .filter((due) => due < until)
      .map((due, i) => ({
        postedOn: daysAfter(due, 1),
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
  const line = (postedOn: string, cost: string, spent: Omit<Spent, 'daysAgo' | 'amount'>): AnsweredLine => ({
    postedOn,
    description: spent.vendor.toUpperCase(),
    amount: `-${cost}`,
    answer: {
      as: 'expense',
      propertyId: spent.home && homes.properties[spent.home],
      category: spent.category,
      vendor: spent.vendor,
      description: spent.what,
    },
  });
  const monthly = MONTHLY.flatMap(({ day: dayOfMonth, cents, shrinksBy, ...spent }) =>
    months.map((month, i) => {
      const drift = spent.category === 'utilities' ? ((i * 37) % 41) * 100 : 0;
      return line(dateIn(month, dayOfMonth), fromCents(cents - i * shrinksBy + drift), spent);
    }),
  );
  const others = NOW_AND_THEN.map(({ daysAgo, amount, ...spent }) => line(day(-daysAgo), amount, spent));
  return [...monthly, ...others];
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
