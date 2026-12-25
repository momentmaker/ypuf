import type { Tenant } from './records.ts';

/** What the rent and the law's deadlines hang on, so a guess at one of these is pointed out. */
export const LEASE_FIELDS = [
  'tenants',
  'startsOn',
  'endsOn',
  'rent',
  'dueDay',
  'graceDays',
  'deposit',
] as const;
export type LeaseField = (typeof LEASE_FIELDS)[number];

/** Photos of the pages, or one PDF. */
export const MOST_LEASE_PHOTOS = 20;
/** Of a PDF. What the form asks for is at the beginning. */
export const MOST_LEASE_PAGES = 30;

/** What automatic reading made of a signed lease. It only fills in a form that a person checks. */
export interface LeaseRead {
  /** Why there is nothing to fill in. Null when there is. */
  problem: 'unreadable' | 'too_long' | null;
  tenants: Tenant[];
  startsOn: string | null;
  /** Null when it says month to month, or nothing. */
  endsOn: string | null;
  rent: string | null;
  dueDay: number | null;
  graceDays: number | null;
  /** All that has to be given back, so with a deposit for a pet. */
  deposit: string | null;
  /** The part of `deposit` that is for a pet. */
  petDeposit: string | null;
  /** The home that it is for, the way the lease writes it. */
  street: string | null;
  zip: string | null;
  /** What else an owner looks up later, such as who mows the lawn. */
  notes: string[];
  /** Which page says so, counted from 1. */
  pages: Partial<Record<LeaseField, number>>;
  /** How many at the end of a long PDF nobody looked at. */
  leftOut: number;
  /** Handwritten, blurry, contradictory, or a guess. */
  unsure: LeaseField[];
}
