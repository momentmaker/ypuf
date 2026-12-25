import { z } from 'zod';
import { fromCents } from '../shared/money.ts';
import type { GovernmentRent } from '../shared/rents.ts';

/** The files that scripts/rents.ts makes, one for each first two digits. */
const Area = z.object({ year: z.number(), rents: z.record(z.string(), z.array(z.number())) });

const MOST_BEDROOMS = 4;
/** HUD's own rule for homes with more, for each one. */
const PERCENT_MORE = 15;

export const areaPath = (zip: string): string => `/rents/${zip.slice(0, 2)}.json`;

/** Null for a ZIP code that HUD has no number for. */
export function governmentRent(area: unknown, zip: string, bedrooms: number): GovernmentRent | null {
  const { data } = Area.safeParse(area);
  const known = data?.rents[zip.slice(0, 5)];
  const whole = Math.floor(bedrooms);
  const dollars = known?.[Math.min(whole, MOST_BEDROOMS)];
  if (!data || dollars === undefined) return null;
  const percent = 100 + Math.max(0, whole - MOST_BEDROOMS) * PERCENT_MORE;
  return { rent: fromCents(Math.round((dollars * percent) / 100) * 100), bedrooms: whole, year: data.year };
}
