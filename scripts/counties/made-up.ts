import type { CountyId, ParcelBuilding } from '../../src/shared/taxes.ts';
import { insertParcels, insertRoll, type Parcel } from './parcel.ts';

/** A home that doesn't exist, for showing ypuf to people without showing anyone's real house. */
export interface MadeUpHome {
  county: CountyId;
  address: string;
  city: string;
  zip: string;
  building: ParcelBuilding;
  livingArea: number;
  yearBuilt: number;
  landValue: number;
  /** What the county says it is worth. */
  marketValue: number;
  /** What the homes around it should say it is worth. */
  similarHomes: number;
}

const ACCOUNT_PREFIX = 'MU';

/** How far each neighbor is from the middle one, in percent: value, size, and land. Then years of age. */
const NEIGHBORS: readonly [value: number, size: number, land: number, years: number][] = [
  [-6.4, -7, 2, -3],
  [-4.9, 3, -4, 1],
  [-4.1, 8, 6, 0],
  [-3.2, -2, 0, 2],
  [-2.3, 5, -2, -1],
  [-1.5, -9, 3, 0],
  [-0.7, 1, 0, 3],
  [0, -4, 5, -2],
  [0.8, 6, -3, 1],
  [1.4, -1, 0, 0],
  [2.6, 9, 4, -4],
  [3.1, -6, -5, 2],
  [4.4, 2, 1, -1],
  [5.2, -3, 0, 1],
  [7.3, 4, 2, 0],
];

const nudge = (value: number, percent: number) => Math.round(value * (1 + percent / 100));

function freeNumbers(home: MadeUpHome, taken: ReadonlySet<string>): string[] {
  const [, number = '0', street = ''] = /^(\d+)\s+(.*)$/.exec(home.address) ?? [];
  const free: string[] = [];
  for (let next = Number(number) + 4; free.length < NEIGHBORS.length; next += 4) {
    const address = `${next} ${street}`;
    if (!taken.has(address.toUpperCase())) free.push(address);
  }
  return free;
}

function onItsStreet(home: MadeUpHome, position: number, taken: ReadonlySet<string>): Parcel[] {
  const shared = {
    city: home.city.toUpperCase(),
    zip: home.zip,
    building: home.building,
    neighborhood: `MADE-UP ${position}`,
    class: 'R4',
    lastYearValue: null,
    isHomestead: false,
  };
  const parcel = (
    i: number,
    own: Pick<Parcel, 'address' | 'livingArea' | 'yearBuilt' | 'landValue' | 'marketValue'>,
  ) => ({
    ...shared,
    ...own,
    account: `${ACCOUNT_PREFIX}${position}${String(i).padStart(2, '0')}`,
    address: own.address.toUpperCase(),
    buildingValue: own.marketValue - own.landValue,
    appraisedValue: own.marketValue,
  });
  const addresses = freeNumbers(home, taken);
  return [
    parcel(0, {
      address: home.address,
      livingArea: home.livingArea,
      yearBuilt: home.yearBuilt,
      landValue: home.landValue,
      marketValue: home.marketValue,
    }),
    ...NEIGHBORS.map(([value, size, land, years], i) => {
      const livingArea = nudge(home.livingArea, size);
      const landValue = nudge(home.landValue, land);
      const rate = (nudge(home.similarHomes, value) - home.landValue) / home.livingArea;
      return parcel(i + 1, {
        address: addresses[i] ?? '',
        livingArea,
        yearBuilt: home.yearBuilt + years,
        landValue,
        marketValue: landValue + Math.round(rate * livingArea),
      });
    }),
  ];
}

/**
 * SQL that puts made-up homes next to whatever real ones are there, and takes away the made-up ones from before.
 * They take the year of the county's real values when it has any.
 */
export function madeUpSql(taxYear: number, homes: readonly MadeUpHome[], loadedAt: Date): string {
  const taken = new Set(homes.map(({ address }) => address.toUpperCase()));
  const counties = [...new Set(homes.map(({ county }) => county))];
  return [
    `DELETE FROM parcels WHERE account LIKE '${ACCOUNT_PREFIX}%';`,
    'DELETE FROM rolls WHERE NOT EXISTS (SELECT 1 FROM parcels WHERE parcels.county = rolls.county);',
    ...counties.flatMap((county) => {
      const roll = {
        county,
        taxYear,
        stage: 'certified',
        asOf: loadedAt.toISOString().slice(0, 10),
      } as const;
      const parcels = homes.flatMap((home, i) =>
        home.county === county ? onItsStreet(home, i + 1, taken) : [],
      );
      return [...insertParcels(roll, parcels), insertRoll(roll, loadedAt, 'INSERT OR IGNORE')];
    }),
    `UPDATE parcels SET tax_year = (SELECT tax_year FROM rolls WHERE rolls.county = parcels.county)
     WHERE account LIKE '${ACCOUNT_PREFIX}%';`,
  ].join('\n');
}
