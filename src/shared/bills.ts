import { monthsAfter } from './dates.ts';
import { t } from './translate.ts';

/** How often a bill can come, in months. */
export const EVERY_MONTHS = [1, 3, 6, 12] as const;

export type EveryMonths = (typeof EVERY_MONTHS)[number];

const WORDS: Record<EveryMonths, string> = {
  1: t`every month`,
  3: t`every 3 months`,
  6: t`every 6 months`,
  12: t`every year`,
};

export const repeatWords = (everyMonths: EveryMonths): string => WORDS[everyMonths];

/** A bill from the 31st comes on the last day of a shorter month, and on the 31st again after it. */
export function nextDue(dueOn: string, everyMonths: EveryMonths, dueDay: number): string {
  return monthsAfter(dueOn, everyMonths, dueDay);
}

export interface LoanCents {
  /** The yearly rate in thousandths of a percent. 6.625% is 6625. */
  rate: number;
  balanceCents: number;
  escrowCents: number;
}

export interface LoanPayment {
  interestCents: number;
  principalCents: number;
  escrowCents: number;
}

const THOUSANDTHS_OF_A_PERCENT = 100_000;

/** Lenders charge a twelfth of the yearly rate on what is owed. What's left of the payment pays the loan down. */
export function splitLoanPayment(cents: number, { rate, balanceCents, escrowCents }: LoanCents): LoanPayment {
  const escrow = Math.min(escrowCents, cents);
  const charged = Math.round((balanceCents * rate) / THOUSANDTHS_OF_A_PERCENT / 12);
  const interest = Math.min(charged, cents - escrow);
  return { interestCents: interest, principalCents: cents - escrow - interest, escrowCents: escrow };
}
