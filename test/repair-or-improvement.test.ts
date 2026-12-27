import { describe, expect, it } from 'vitest';
import type { CategoryId } from '../src/shared/categories.ts';
import { guessCategory } from '../src/shared/expense-words.ts';
import {
  adviseOnWork,
  mayBeOther,
  smallTaxpayerLimit,
  type WorkFact,
} from '../src/shared/repair-or-improvement.ts';

const BIG = 6_800_00;

describe('adviseOnWork', () => {
  it.each<[string, WorkFact[], string, string | null]>([
    ['nothing ticked', [], 'repair', null],
    ['upkeep', ['routine'], 'repair', 'routine maintenance'],
    ['a problem from before the purchase', ['old_problem'], 'improvement', 'betterment'],
    ['a new room', ['better'], 'improvement', 'betterment'],
    ['a whole new roof', ['replaced'], 'improvement', 'restoration'],
    ['a garage made into an apartment', ['new_use'], 'improvement', 'adaptation'],
    ['a fridge', ['loose'], 'own_item', null],
    ['a big replacement that was expected', ['replaced', 'routine'], 'repair', 'routine maintenance'],
    // The routine maintenance safe harbor never covers a betterment.
    ['expected work that also made it better', ['better', 'routine'], 'improvement', 'betterment'],
  ])('answers for %s', (_what, facts, leansTo, rule) => {
    // #when
    const advice = adviseOnWork(facts, BIG);

    // #then
    expect({ leansTo: advice.leansTo, rule: advice.rule }).toEqual({ leansTo, rule });
  });

  it('files an appliance as 5-year property', () => {
    // #when
    const { category, depreciatesAs } = adviseOnWork(['loose'], BIG);

    // #then
    expect([category, depreciatesAs]).toEqual(['improvement', 'five_year']);
  });

  it.each([
    [2_500_00, 1],
    [2_500_01, 0],
  ])('offers the small-cost choice for %i cents: %i', (cents, ways) => {
    expect(adviseOnWork(['replaced'], cents).waysToDeductNow).toHaveLength(ways);
  });

  it('offers the small-landlord choice while the year’s work stays under the limit', () => {
    // #when
    const under = adviseOnWork(['replaced'], BIG, { spentCents: 4_000_00, limitCents: 4_560_00 });
    const over = adviseOnWork(['replaced'], BIG, { spentCents: 4_600_00, limitCents: 4_560_00 });

    // #then
    expect([under.waysToDeductNow.length, over.waysToDeductNow.length]).toEqual([1, 0]);
  });

  it('needs no special choice to deduct a repair', () => {
    expect(adviseOnWork([], 300_00, { spentCents: 1, limitCents: 2 }).waysToDeductNow).toEqual([]);
  });
});

describe('smallTaxpayerLimit', () => {
  it.each([
    ['2% of the building', 228_000_00, 4_560_00],
    ['$10,000 for an expensive building', 900_000_00, 10_000_00],
    ['nothing above a million dollars', 1_000_000_01, null],
    ['nothing without a cost', 0, null],
  ])('is %s', (_what, cost, limit) => {
    expect(smallTaxpayerLimit(cost)).toBe(limit);
  });
});

describe('mayBeOther', () => {
  it.each<[CategoryId, number, string, string | null]>([
    ['repairs', 6_800_00, 'Work on the house', 'improvement'],
    ['repairs', 1_900_00, 'Water heater', 'improvement'],
    ['repairs', 180_00, 'New faucet', null],
    ['repairs', 900_00, 'Fixed a leak', null],
    ['improvement', 240_00, 'Repaired the fence', 'repair'],
    ['improvement', 9_000_00, 'New roof', null],
    ['insurance', 9_000_00, 'Replacement policy', null],
  ])('for %s of %i cents, "%s"', (category, cents, words, other) => {
    expect(mayBeOther({ category, cents, words })).toBe(other);
  });
});

describe('guessCategory', () => {
  it.each<[string, CategoryId | null]>([
    ['Pool guy', 'cleaning_maintenance'],
    ['HOA', 'other'],
    ['Water bill', 'utilities'],
    ['Water heater', 'improvement'],
    ['Water heater repair', 'repairs'],
    ['Property tax', 'taxes'],
    ['Tax prep', 'legal_professional'],
    ['Mortgage', 'mortgage_interest'],
    ['Mortgage principal', 'principal'],
    ['Plumber', 'repairs'],
    ['Air filters', 'supplies'],
    ['Repaint the porch', 'repairs'],
    ['Locksmith', 'repairs'],
    ['Rekeying', 'repairs'],
    ['Lightbulbs', 'supplies'],
    ['保险', 'insurance'],
    ['装修', 'improvement'],
    ['翻修厨房', 'improvement'],
    ['维修', 'repairs'],
    ['水费', 'utilities'],
    ['灯泡', 'supplies'],
    ['Miguel', null],
  ])('reads "%s" as %s', (words, category) => {
    expect(guessCategory(words)).toBe(category);
  });
});
