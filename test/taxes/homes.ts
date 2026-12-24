import { env } from 'cloudflare:workers';
import { type Roll, toSqlFiles } from '../../scripts/counties/parcel.ts';
import type { CountyHome } from '../../src/shared/taxes.ts';

/** A made-up home: 2,000 square feet at $150 a foot, on land worth $100,000. */
export const HOME: CountyHome = {
  county: 'travis',
  account: '900000',
  taxYear: 2026,
  address: '4242 MADEUP LN',
  city: 'AUSTIN',
  zip: '78799',
  building: 'house',
  neighborhood: 'Z100',
  class: 'WW5',
  livingArea: 2000,
  yearBuilt: 1998,
  landValue: 100_000,
  buildingValue: 300_000,
  marketValue: 400_000,
  appraisedValue: 400_000,
  lastYearValue: null,
};

/** The county's record of the property that `propertyInput` makes. */
export const CREEK_HOUSE: CountyHome = {
  ...HOME,
  county: 'williamson',
  account: 'R900000',
  address: '100 TEST CREEK DR',
  city: 'ROUND ROCK',
  zip: '78664',
};

/** Homes just like it, except for what the county puts on each square foot. */
export function neighborsAt(
  rates: number[],
  changes: Partial<CountyHome> = {},
  home: CountyHome = HOME,
): CountyHome[] {
  return rates.map((rate, i) => {
    const other = {
      ...home,
      account: home.account.replace(/\d+/, (number) => String(Number(number) + i + 1)),
      address: home.address.replace(/^\d+/, (number) => String(Number(number) + 10 * (i + 1))),
      ...changes,
    };
    const buildingValue = rate * other.livingArea;
    const marketValue = other.landValue + buildingValue;
    return { ...other, buildingValue, marketValue, appraisedValue: marketValue };
  });
}

/** The county puts $150 on each square foot of the Creek house, and $130 on the homes around it. */
export const CREEK_STREET = [CREEK_HOUSE, ...neighborsAt([126, 128, 130, 132, 134], {}, CREEK_HOUSE)];

interface Seed {
  homes?: CountyHome[];
  homesteads?: string[];
  roll?: Partial<Roll>;
  loadedAt?: Date;
}

export async function seedCounty({
  homes = CREEK_STREET,
  homesteads = [],
  roll,
  loadedAt = new Date('2026-12-01T00:00:00Z'),
}: Seed = {}): Promise<void> {
  if (!env.COUNTIES) throw new Error('The tests need the county database');
  const parcels = homes.map((home) => ({ ...home, isHomestead: homesteads.includes(home.account) }));
  const files = toSqlFiles(
    { county: 'williamson', taxYear: 2026, stage: 'certified', asOf: '2026-11-25', ...roll },
    parcels,
    loadedAt,
  );
  const statements = files.flatMap((file) => file.split(/;\n?/).filter(Boolean));
  for (const statement of statements) await env.COUNTIES.prepare(statement).run();
}
