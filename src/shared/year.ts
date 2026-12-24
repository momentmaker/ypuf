import { plural } from './format.ts';
import { dollars } from './money.ts';
import { MANAGER_PERCENT, managerCut } from './report.ts';

export const HANDLED_KINDS = [
  'payment',
  'bill',
  'expense',
  'repair',
  'message',
  'lease',
  'deposit',
  'protest',
] as const;

export type HandledKind = (typeof HANDLED_KINDS)[number];

/** What a landlord got done in a year. */
export interface YearInReview {
  year: number;
  /** The most first. What never happened is left out. */
  handled: { kind: HandledKind; count: number }[];
  total: number;
  /** What tenants paid. */
  rent: string;
  /** How often an AI did something for them. */
  agentCount: number;
  /** The first year with anything in it. Null while there is nothing. */
  firstYear: number | null;
}

const WORDS: Record<HandledKind, [one: string, many?: string]> = {
  payment: ['rent payment logged', 'rent payments logged'],
  bill: ['bill paid', 'bills paid'],
  expense: ['expense logged', 'expenses logged'],
  repair: ['repair done', 'repairs done'],
  message: ['message to tenants', 'messages to tenants'],
  lease: ['lease signed', 'leases signed'],
  deposit: ['deposit settled', 'deposits settled'],
  protest: ['property tax protest filed', 'property tax protests filed'],
};

export const handledWords = ({ kind, count }: YearInReview['handled'][number]): string =>
  plural(count, ...WORDS[kind]);

/** Until March, people still look back at the year before. */
export function yearToShow(today: string): number {
  const [year = 0, month = 0] = today.split('-').map(Number);
  return month < 3 ? year - 1 : year;
}

/** When people look back: from the week before New Year's until the end of January. */
export function isYearEnd(today: string): boolean {
  const day = today.slice(5);
  return day >= '12-24' || day < '02-01';
}

export interface YearLine {
  number: string;
  words: string;
}

const MOST_LINES = 3;

export const wholeDollars = (amount: string): string =>
  dollars(Math.round(Number(amount)).toFixed(2)).replace(/\.00$/, '');

/** The few lines on the picture. Money is only there for people who want it there. */
export function yearLines({ total, rent, handled }: YearInReview, hasMoney: boolean): YearLine[] {
  const things = { number: String(total), words: total === 1 ? 'thing handled' : 'things handled' };
  const isPaid = Number(rent) > 0;
  if (hasMoney && isPaid) {
    return [
      things,
      { number: wholeDollars(rent), words: 'in rent came in' },
      {
        number: wholeDollars(managerCut(rent)),
        words: `a manager at ${MANAGER_PERCENT}% would have kept`,
      },
    ];
  }
  const parts = handled.slice(0, MOST_LINES - 1).map((one) => {
    const [number = '', ...words] = handledWords(one).split(' ');
    return { number, words: words.join(' ') };
  });
  return [things, ...parts];
}
