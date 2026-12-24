import { describe, expect, it } from 'vitest';
import { atNoticeValue, buildCase } from '../../src/server/taxes/case.ts';
import type { CountyHome } from '../../src/shared/taxes.ts';
import { HOME, neighborsAt } from './homes.ts';

const TEN = [120, 122, 124, 126, 128, 130, 132, 134, 136, 138];
const RATE = 2;

const caseOf = (neighbors: CountyHome[], home = HOME) => buildCase(home, neighbors, RATE);

describe('which homes are compared', () => {
  it.each<[string, Partial<CountyHome>]>([
    ['another kind of building', { building: 'duplex' }],
    ['another neighborhood', { neighborhood: 'Z200' }],
    ['a better-made building', { class: 'WW7' }],
    ['another county', { county: 'williamson' }],
    ['another tax year', { taxYear: 2025 }],
    ['a home still being built when the year began', { yearBuilt: 2026 }],
    ['a much bigger home', { livingArea: 2600 }],
    ['a much older home', { yearBuilt: 1970 }],
    ['a home nobody knows the age of', { yearBuilt: null }],
  ])('never %s', (_what, changes) => {
    // #given
    const others = neighborsAt([10, 10, 10], { ...changes }).map((home) => ({
      ...home,
      account: `x${home.account}`,
    }));
    // #when
    const { comparables } = caseOf([...neighborsAt(TEN), ...others]);
    // #then
    expect(comparables.map((home) => home.account).filter((account) => account.startsWith('x'))).toEqual([]);
  });

  it('never the home itself', () => {
    // #when
    const { comparables } = caseOf([HOME, ...neighborsAt(TEN)]);
    // #then
    expect(comparables.map((home) => home.account)).not.toContain(HOME.account);
  });

  it('compares a duplex with duplexes', () => {
    // #given
    const duplex: CountyHome = { ...HOME, building: 'duplex' };
    // #when
    const { comparables } = caseOf(
      [...neighborsAt(TEN), ...neighborsAt([90, 91, 92, 93, 94], { building: 'duplex' })],
      duplex,
    );
    // #then
    expect(new Set(comparables.map((home) => home.building))).toEqual(new Set(['duplex']));
  });

  it('stays close in size and age when there are plenty of homes', () => {
    // #given
    const further = neighborsAt([10], { livingArea: 2280 });
    // #when
    const { closeness, found } = caseOf([...neighborsAt(TEN), ...further]);
    // #then
    expect({ closeness, found }).toEqual({ closeness: { sizePercent: 10, years: 5 }, found: 10 });
  });

  it('looks further when there are too few close ones', () => {
    // #given
    const older = neighborsAt([120, 122, 124, 126, 128], { yearBuilt: 1985 });
    // #when
    const { closeness, found } = caseOf(older);
    // #then
    expect({ closeness, found }).toEqual({ closeness: { sizePercent: 25, years: 15 }, found: 5 });
  });

  it('keeps the 15 nearest in size, and says how many there were', () => {
    // #given
    const near = neighborsAt(Array.from({ length: 15 }, () => 130));
    const lessNear = neighborsAt([50, 50, 50, 50, 50], { livingArea: 2150 }).map((home) => ({
      ...home,
      account: `x${home.account}`,
    }));
    // #when
    const { comparables, found } = caseOf([...lessNear, ...near]);
    // #then
    expect({ lowest: comparables[0]?.buildingRate, count: comparables.length, found }).toEqual({
      lowest: 130,
      count: 15,
      found: 20,
    });
  });

  it('keeps homes that hurt the case along with homes that help it', () => {
    // #when
    const { comparables } = caseOf(neighborsAt([100, 110, 120, 200, 210]));
    // #then
    expect(comparables.map((home) => home.buildingRate)).toEqual([100, 110, 120, 200, 210]);
  });

  it.each<[string, Partial<CountyHome>]>([
    ['on rural land, where the barns count for more than the house', { building: 'rural' }],
    ['when the county does not say how old the home is', { yearBuilt: null }],
  ])('says it cannot tell %s', (_what, changes) => {
    // #when
    const { verdict } = caseOf(neighborsAt(TEN, changes), { ...HOME, ...changes });
    // #then
    expect(verdict).toBe('unknown');
  });

  it('says it cannot tell with fewer than five similar homes', () => {
    // #when
    const result = caseOf(neighborsAt([100, 100, 100, 100]));
    // #then
    expect(result).toMatchObject({ verdict: 'unknown', opinion: null, comparables: [] });
  });
});

describe('the math', () => {
  it("adjusts each home to the owner's land and size", () => {
    // #given
    const smaller = neighborsAt([120, 120, 120, 120, 120], { livingArea: 1900, landValue: 175_000 });
    // #when
    const { comparables } = caseOf(smaller);
    // #then
    expect(comparables[0]).toMatchObject({ buildingRate: 120, adjustedValue: 100_000 + 120 * 2000 });
  });

  it('takes the middle value when there is an odd number of homes', () => {
    // #when
    const { opinion } = caseOf(neighborsAt([100, 110, 120, 200, 210]));
    // #then
    expect(opinion).toBe(100_000 + 120 * 2000);
  });

  it('takes the average of the two in the middle when there is an even number', () => {
    // #when
    const { opinion } = caseOf(neighborsAt([100, 110, 120, 130, 200, 210]));
    // #then
    expect(opinion).toBe(100_000 + 125 * 2000);
  });

  it('says how far the county is above similar homes', () => {
    // #when
    const { gapPercent } = caseOf(neighborsAt([130, 130, 130, 130, 130]));
    // #then
    expect(gapPercent).toBe(10);
  });

  it("figures a year's savings with the owner's tax rate", () => {
    // #when
    const { savings } = buildCase(HOME, neighborsAt([130, 130, 130, 130, 130]), 1.8);
    // #then
    expect(savings?.ifTheyAgree).toBe(720);
  });

  it('never promises more than the whole gap as the usual saving', () => {
    // #when
    const { savings } = caseOf(neighborsAt([143, 143, 143, 143, 143]));
    // #then
    expect(savings).toEqual({ ifTheyAgree: 280, usually: 280 });
  });

  it('counts savings only below what the owner pays tax on now', () => {
    // #given
    const capped = { ...HOME, appraisedValue: 370_000 };
    // #when
    const { savings } = caseOf(neighborsAt([130, 130, 130, 130, 130]), capped);
    // #then
    expect(savings?.ifTheyAgree).toBe(200);
  });
});

describe('the verdict', () => {
  const at = (rate: number, home = HOME) => caseOf(neighborsAt([rate, rate, rate, rate, rate]), home).verdict;

  it('is to protest when similar homes are clearly lower', () => {
    expect(at(130)).toBe('protest');
  });

  it('is not to protest when similar homes are higher', () => {
    expect(at(160)).toBe('fair');
  });

  it('is not to protest when similar homes are the same', () => {
    expect(at(150)).toBe('fair');
  });

  it('is not worth it when they are only a little lower', () => {
    expect(at(146)).toBe('small');
  });

  it('is not worth it when it would save less than $100 a year', () => {
    // #given
    const cheap = {
      ...HOME,
      landValue: 10_000,
      livingArea: 500,
      buildingValue: 75_000,
      marketValue: 85_000,
      appraisedValue: 85_000,
    };
    const neighbors = neighborsAt([142, 142, 142, 142, 142], { livingArea: 500 });
    // #then
    expect(caseOf(neighbors, cheap).verdict).toBe('small');
  });

  it('says a cap already keeps the tax lower', () => {
    expect(at(130, { ...HOME, appraisedValue: 350_000 })).toBe('capped');
  });
});

describe('the odds', () => {
  it('come with a clear gap', () => {
    // #when
    const { odds } = caseOf(neighborsAt([130, 130, 130, 130, 130]));
    // #then
    expect(odds).toEqual({
      protests: 96,
      loweredPercent: 71,
      usualCutPercent: 8.7,
      lowCutPercent: 3.3,
      highCutPercent: 13.7,
    });
  });

  it('are left out when there is no case to have odds on', () => {
    // #when
    const { odds } = caseOf(neighborsAt([160, 160, 160, 160, 160]));
    // #then
    expect(odds).toBeNull();
  });
});

describe('the value on the notice', () => {
  it("takes the place of the county's own number", () => {
    expect(atNoticeValue(HOME, 450_000)).toMatchObject({ marketValue: 450_000, appraisedValue: 450_000 });
  });

  it('leaves a capped value where it is', () => {
    // #given
    const capped = { ...HOME, appraisedValue: 350_000 };
    // #then
    expect(atNoticeValue(capped, 450_000)).toMatchObject({ marketValue: 450_000, appraisedValue: 350_000 });
  });

  it('changes nothing when the owner did not give one', () => {
    expect(atNoticeValue(HOME, null)).toEqual(HOME);
  });
});
