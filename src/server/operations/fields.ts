import { z } from 'zod';
import { AMOUNT_PATTERN, toCents } from '../../shared/money.ts';

const NO_CONTROL_CHARACTERS = /^\P{Cc}*$/u;

export const id = z.uuid();

/** People's ids come from the sign-in library, which does not use UUIDs. */
export const userId = z.string().min(1).max(64);

export const line = (max: number) =>
  z.string().trim().min(1).max(max).regex(NO_CONTROL_CHARACTERS, 'Must be a single line of text');

export const paragraph = z.string().trim().min(1).max(5000);

export const date = z.iso.date().describe('YYYY-MM-DD');

export const year = z.number().int().min(1900).max(2200);

export const price = z
  .string()
  .regex(AMOUNT_PATTERN, 'Use dollars such as "1250.00", without $ or commas')
  .describe('Dollars as text, such as "1250.00"');

export const amount = price
  .refine((value) => !AMOUNT_PATTERN.test(value) || toCents(value) !== 0, 'Must not be zero')
  .describe('Dollars as text, such as "45.10". Negative for a refund.');
