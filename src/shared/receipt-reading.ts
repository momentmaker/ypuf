import type { CategoryId } from './categories.ts';

/** What the money and the taxes hang on, so a guess at one of these is pointed out. */
export const READ_FIELDS = ['vendor', 'spentOn', 'amount'] as const;
export type ReadField = (typeof READ_FIELDS)[number];

/** What automatic reading made of a receipt. It only fills in a form that a person checks. */
export interface ReceiptRead {
  /** Why there is nothing to fill in. Null when there is. */
  problem: 'unreadable' | 'too_long' | null;
  vendor: string | null;
  spentOn: string | null;
  amount: string | null;
  description: string | null;
  category: CategoryId | null;
  /** Where the work was done or the things went, the way the receipt writes it. */
  street: string | null;
  zip: string | null;
  /** Faded, cut off, handwritten, or a guess. */
  unsure: ReadField[];
}

export interface ReceiptReading {
  /** Null until the person says yes or no. */
  isOn: boolean | null;
  /** How many receipts they may still have read this month. Null when there is no limit. */
  left: number | null;
  perMonth: number | null;
}
