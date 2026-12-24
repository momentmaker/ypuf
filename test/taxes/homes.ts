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

/** Homes just like it, except for what the county puts on each square foot. */
export function neighborsAt(rates: number[], changes: Partial<CountyHome> = {}): CountyHome[] {
  return rates.map((rate, i) => {
    const home = { ...HOME, account: String(900_001 + i), address: `${4300 + i} MADEUP LN`, ...changes };
    const buildingValue = rate * home.livingArea;
    const marketValue = home.landValue + buildingValue;
    return { ...home, buildingValue, marketValue, appraisedValue: marketValue };
  });
}
