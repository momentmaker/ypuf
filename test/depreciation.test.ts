import { describe, expect, it } from 'vitest';
import {
  type Building,
  depreciate,
  depreciationCents,
  depreciationRate,
  type Improvement,
  landSharePercent,
  type RecoveryYears,
  recoveryYears,
} from '../src/shared/depreciation.ts';

const wholeDollars = (cents: number) => Math.round(cents / 100);

const HOUSE: Building = {
  kind: 'single_family',
  priceCents: 185_000_00,
  landShareBasisPoints: 1351,
  inServiceOn: '2025-02-08',
};

const improvement = (fields: Partial<Improvement> = {}): Improvement => ({
  id: 'roof',
  label: 'New roof',
  cents: 12_000_00,
  inServiceOn: '2026-07-10',
  asset: 'building',
  ...fields,
});

describe('worked examples from the IRS', () => {
  it.each<[string, number, RecoveryYears, string, number, number]>([
    // Publication 527 (2025), chapter 2, Table 2-2d example
    ['a $160,000 house first rented on February 8', 160_000_00, 27.5, '2025-02-08', 2025, 5_091],
    // Publication 527 (2025), chapter 4, the home that became a rental
    ['a $147,000 home first rented on August 1', 147_000_00, 27.5, '2025-08-01', 2025, 2_005],
    // Publication 946 (2025), chapter 4, the property sold in its third year: a full year of depreciation
    ['a $100,000 rental in its third year', 100_000_00, 27.5, '2023-07-02', 2025, 3_636],
    // Publication 946 (2025), chapter 4, Example 1, Table A-7a
    ['a $100,000 shop in its first year', 100_000_00, 39, '2025-03-08', 2025, 2_033],
    ['the same shop in its second year', 100_000_00, 39, '2025-03-08', 2026, 2_564],
  ])('depreciates %s', (_what, cents, years, inServiceOn, year, dollars) => {
    // #when
    const result = depreciationCents(cents, years, inServiceOn, year);

    // #then
    expect(wholeDollars(result)).toBe(dollars);
  });

  it('uses 3.636% in the sixth year of a house first rented in February 2020', () => {
    // Publication 527 (2025), chapter 3, the worked return
    expect(depreciationRate(27.5, '2020-02-01', 2025)).toBe(3636);
  });
});

describe('depreciationRate', () => {
  const months = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));

  it.each(([27.5, 39] as const).flatMap((years) => months.map((month) => [years, month] as const)))(
    'spreads exactly the whole cost over %s years from month %s',
    (years, month) => {
      // #given
      const lifetime = Array.from({ length: 45 }, (_, i) => 2000 + i);

      // #when
      const total = lifetime.reduce(
        (sum, year) => sum + depreciationRate(years, `2000-${month}-15`, year),
        0,
      );

      // #then
      expect(total).toBe(100_000);
    },
  );

  it('is nothing before the place was ready to rent', () => {
    expect(depreciationRate(27.5, '2026-03-01', 2025)).toBe(0);
  });
});

describe('recoveryYears', () => {
  it.each([
    ['single_family', 27.5],
    ['multi_family', 27.5],
    ['commercial', 39],
    ['short_term', 39],
    ['land', null],
    ['other', null],
  ] as const)('gives %s %s years', (kind, years) => {
    expect(recoveryYears(kind)).toBe(years);
  });
});

describe('landSharePercent', () => {
  it("works out the land's part from the county's two values", () => {
    expect(landSharePercent(82_000, 246_000)).toBe(25);
  });

  it('says nothing when the county has no values', () => {
    expect(landSharePercent(0, 0)).toBeNull();
  });
});

describe('depreciate', () => {
  it('leaves the land out', () => {
    // #when
    const { items } = depreciate({ ...HOUSE, landShareBasisPoints: 2_500 }, [], 2026);

    // #then
    expect(items.map(({ costCents }) => costCents)).toEqual([138_750_00]);
  });

  it('spreads an improvement over its own years', () => {
    // #when
    const { items } = depreciate(HOUSE, [improvement()], 2026);

    // #then
    expect(items.find(({ expenseId }) => expenseId === 'roof')).toMatchObject({ rate: 1667, cents: 200_04 });
  });

  it('starts an improvement made before the first tenant when the place was ready to rent', () => {
    // #when
    const { items } = depreciate(HOUSE, [improvement({ inServiceOn: '2024-11-20' })], 2026);

    // #then
    expect(items.find(({ expenseId }) => expenseId === 'roof')?.inServiceOn).toBe('2025-02-08');
  });

  it('leaves out an improvement from a later year', () => {
    // #when
    const { items, unworked } = depreciate(HOUSE, [improvement({ inServiceOn: '2027-01-05' })], 2026);

    // #then
    expect([...items, ...unworked].map(({ expenseId }) => expenseId)).toEqual([null]);
  });

  it('names what it still has to know about the building', () => {
    // #given
    const building = { ...HOUSE, landShareBasisPoints: null, inServiceOn: null };

    // #when
    const { missing } = depreciate(building, [], 2026);

    // #then
    expect(missing).toEqual(['land_share', 'date']);
  });

  it('still depreciates improvements while it knows nothing about the building', () => {
    // #given
    const building = { ...HOUSE, priceCents: null, landShareBasisPoints: null, inServiceOn: null };

    // #when
    const { cents } = depreciate(building, [improvement()], 2026);

    // #then
    expect(cents).toBe(200_04);
  });

  it('leaves appliances and fences to the tax preparer', () => {
    // #given
    const costs = [
      improvement({ id: 'fridge', asset: 'five_year' }),
      improvement({ id: 'fence', asset: 'fifteen_year' }),
    ];

    // #when
    const { unworked } = depreciate(HOUSE, costs, 2026);

    // #then
    expect(unworked.map(({ expenseId, why }) => [expenseId, why])).toEqual([
      ['fridge', 'five_year'],
      ['fence', 'fifteen_year'],
    ]);
  });

  it('forgets an appliance once it is written off', () => {
    // #given
    const old = improvement({ asset: 'five_year', inServiceOn: '2019-03-01' });

    // #when
    const { unworked } = depreciate({ ...HOUSE, inServiceOn: '2018-01-01' }, [old], 2026);

    // #then
    expect(unworked).toEqual([]);
  });

  it('never depreciates land', () => {
    // #when
    const result = depreciate({ ...HOUSE, kind: 'land' }, [], 2026);

    // #then
    expect(result).toEqual({ items: [], missing: [], unworked: [], cents: 0 });
  });

  it('leaves a building from before today’s rules to the tax preparer', () => {
    // #when
    const { unworked } = depreciate({ ...HOUSE, inServiceOn: '1986-06-01' }, [], 2026);

    // #then
    expect(unworked.map(({ why }) => why)).toEqual(['old_rules']);
  });
});
