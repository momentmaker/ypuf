import type { PropertyEarnings } from '../shared/earnings.ts';
import { toCents } from '../shared/money.ts';

export type KeptPart = 'costs' | 'loan' | 'last' | 'kept';

type Money = Pick<PropertyEarnings, 'rent' | 'costs' | 'loan' | 'improvements' | 'left'>;

export interface KeptBar {
  /** In the same order for every home. Money that came back takes no room. */
  parts: { kind: KeptPart; amount: string }[];
  /** All of them together, in cents. */
  total: number;
  /** Where the rent would end, from 0 to 1. Null when it covers everything. */
  rentEndsAt: number | null;
}

/** Where the rent went, or more than the rent. */
export function keptBar({ rent, costs, loan, improvements, left }: Money): KeptBar {
  const all: KeptBar['parts'] = [
    { kind: 'costs', amount: costs },
    { kind: 'loan', amount: loan },
    { kind: 'last', amount: improvements },
    { kind: 'kept', amount: left },
  ];
  const parts = all.filter(({ amount }) => toCents(amount) > 0);
  const total = parts.reduce((cents, { amount }) => cents + toCents(amount), 0);
  const isShort = toCents(left) < 0 && toCents(rent) > 0;
  return { parts, total, rentEndsAt: isShort ? toCents(rent) / total : null };
}

/** The bars of all homes are drawn to one scale. */
export const longestBar = (homes: Money[]): number =>
  Math.max(1, ...homes.map((home) => keptBar(home).total));
