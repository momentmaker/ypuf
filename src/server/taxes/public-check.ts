import { z } from 'zod';
import {
  COUNTY_IDS,
  type CountyHome,
  type PublicAnswer,
  type PublicCheck,
  type PublicHome,
  USUAL_TAX_RATE,
} from '../../shared/taxes.ts';
import { AppError } from '../errors.ts';
import { buildCase } from './case.ts';
import { nextSeason, seasonOf } from './deadline.ts';
import { findHome } from './match.ts';
import { findByAccount, findCandidates, findNeighbors } from './parcels.ts';
import { readRolls } from './standing.ts';

const question = z.union([
  z.strictObject({ street: z.string().trim().min(1).max(200), zip: z.string().trim().max(10).default('') }),
  z.strictObject({ county: z.enum(COUNTY_IDS), account: z.string().min(1).max(30) }),
]);

export function toPublic(home: CountyHome): PublicHome {
  const { county, account, address, city, zip, building, livingArea, yearBuilt, marketValue } = home;
  return { county, account, address, city, zip, building, livingArea, yearBuilt, marketValue };
}

async function answer(
  counties: D1Database,
  home: CountyHome,
  asOf: string,
  today: string,
): Promise<PublicAnswer> {
  const [neighbors = []] = await findNeighbors(counties, [home]);
  const { comparables, verdict, opinion, gapPercent, savings, odds } = buildCase(
    home,
    neighbors,
    USUAL_TAX_RATE,
  );
  const [lowest, highest] = [comparables[0], comparables.at(-1)];
  return {
    home: toPublic(home),
    taxYear: home.taxYear,
    asOf,
    verdict,
    opinion,
    range: lowest && highest ? [lowest.adjustedValue, highest.adjustedValue] : null,
    comparedWith: comparables.length,
    gapPercent,
    savings,
    odds,
    season: seasonOf(home.taxYear, today),
    nextSeason: nextSeason(today),
  };
}

/** Looks up any address, for a visitor without an account. */
export async function checkAddress(
  counties: D1Database | null,
  input: unknown,
  now: Date,
): Promise<PublicCheck> {
  const parsed = question.safeParse(input);
  if (!parsed.success) throw new AppError('invalid_input', 'Type a street address, such as 123 Main St.');
  const rolls = await readRolls(counties);
  if (!counties || rolls.length === 0) return { kind: 'no_data' };
  const asked = parsed.data;
  const today = now.toISOString().slice(0, 10);
  const reply = async (home: CountyHome): Promise<PublicCheck> => {
    const asOf = rolls.find((roll) => roll.county === home.county)?.asOf ?? '';
    return { kind: 'answer', answer: await answer(counties, home, asOf, today) };
  };

  if ('account' in asked) {
    const [[home] = []] = await findByAccount(counties, [asked]);
    return home ? reply(home) : { kind: 'not_found' };
  }
  const [candidates = []] = await findCandidates(counties, [asked]);
  const found = findHome(asked, candidates);
  if (found.kind === 'matched') return reply(found.home);
  return found.kind === 'choose' ? { kind: 'choose', homes: found.choices.map(toPublic) } : found;
}
