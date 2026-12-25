import type { CategoryId } from '../../shared/categories.ts';

/** What public/demo/receipt-paint.jpg says. It has no date on it. */
export const PAINT = {
  amount: '86.42',
  category: 'repairs' satisfies CategoryId,
  vendor: 'Hill Country Paint',
} as const;
