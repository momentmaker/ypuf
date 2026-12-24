import { describe, expect, it } from 'vitest';
import { contractorFormDue, contractorThreshold } from '../src/shared/irs.ts';
import { filingFor, type OwnerShare, personalUseWords } from '../src/shared/schedule-e.ts';
import {
  type CheckKind,
  checkYear,
  type YearEndCheck,
  type YearExpense,
  type YearProperty,
  type YearRecords,
} from '../src/shared/year-end.ts';

const HOUSE: YearProperty = {
  id: 'house',
  name: 'Cypress Dr',
  kind: 'single_family',
  purchasedOn: '2021-06-01',
  missing: [],
  buildingCents: 228_000_00,
};

let count = 0;
const spent = (fields: Partial<YearExpense> = {}): YearExpense => {
  count += 1;
  return {
    id: `expense ${count}`,
    propertyId: 'house',
    spentOn: '2026-05-04',
    cents: 100_00,
    category: 'repairs',
    vendor: null,
    name: null,
    description: null,
    hasReceipt: true,
    noReceipt: false,
    isPartOfPayment: false,
    ...fields,
  };
};

const TIDY = [
  spent({ category: 'taxes' }),
  spent({ category: 'insurance' }),
  spent({ category: 'auto_travel' }),
];

const monthly = (months: number[], fields: Partial<YearExpense>) =>
  months.map((month) => spent({ spentOn: `2026-${String(month).padStart(2, '0')}-05`, ...fields }));

function check(expenses: YearExpense[], records: Partial<YearRecords> = {}): YearEndCheck[] {
  return checkYear({
    year: 2026,
    today: '2026-12-24',
    properties: [HOUSE],
    expenses: [...TIDY, ...expenses],
    ...records,
  });
}

const kinds = (checks: YearEndCheck[]): CheckKind[] => checks.map(({ kind }) => kind);

describe('checkYear', () => {
  it('has nothing to say about a tidy year', () => {
    expect(check([])).toEqual([]);
  });

  it('asks about insurance, property tax, and driving when there is none', () => {
    // #when
    const checks = check([], { expenses: [spent()] });

    // #then
    expect(kinds(checks)).toEqual(['no_property_tax', 'no_insurance', 'mileage']);
  });

  it('doesn’t ask about insurance on land', () => {
    // #when
    const checks = check([], { properties: [{ ...HOUSE, kind: 'land' }], expenses: [spent()] });

    // #then
    expect(kinds(checks)).not.toContain('no_insurance');
  });

  it('leaves out a property bought after the year', () => {
    // #given
    const later = { ...HOUSE, id: 'later', purchasedOn: '2027-02-01' };

    // #when
    const checks = check([], { properties: [HOUSE, later] });

    // #then
    expect(checks).toEqual([]);
  });

  describe('a month missing from something monthly', () => {
    const POOL = { name: 'Pool guy', category: 'cleaning_maintenance' } as const;

    it('names the month', () => {
      // #when
      const checks = check(monthly([1, 2, 4, 5, 6, 7, 8, 9, 10, 11], POOL));

      // #then
      expect(checks.map(({ title }) => title)).toEqual(['Pool guy at Cypress Dr: nothing in March']);
    });

    it('waits for the month to be over', () => {
      expect(check(monthly([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], POOL))).toEqual([]);
    });

    it('doesn’t mind a payment that slipped into the next month', () => {
      // #given
      const paid = [
        ...monthly([1, 3, 4, 5, 6, 7, 8, 9, 10, 11], POOL),
        spent({ ...POOL, spentOn: '2026-03-31' }),
      ];

      // #then
      expect(check(paid)).toEqual([]);
    });

    it('doesn’t expect anything from before the property was bought', () => {
      // #given
      const properties = [{ ...HOUSE, purchasedOn: '2026-03-12' }];

      // #then
      expect(check(monthly([4, 5, 6, 7, 8, 9, 10, 11], POOL), { properties })).toEqual([]);
    });

    it('leaves alone what only happens now and then', () => {
      expect(check(monthly([2, 6, 9], POOL))).toEqual([]);
    });
  });

  it('asks whether equal mortgage payments are only interest', () => {
    // #given
    const all = Array.from({ length: 11 }, (_, i) => i + 1);
    const same = monthly(all, { category: 'mortgage_interest', vendor: 'First Bank', cents: 1_842_10 });

    // #then
    expect(kinds(check(same))).toEqual(['whole_mortgage']);
  });

  it('doesn’t ask about interest that was already split from its payment', () => {
    // #given
    const all = Array.from({ length: 11 }, (_, i) => i + 1);
    const split = monthly(all, {
      category: 'mortgage_interest',
      vendor: 'First Bank',
      cents: 912_00,
      isPartOfPayment: true,
    });

    // #then
    expect(check(split)).toEqual([]);
  });

  it('asks about a big repair', () => {
    // #given
    const roof = spent({ description: 'Roof', cents: 6_800_00 });

    // #when
    const checks = check([roof]);

    // #then
    expect(checks.map(({ kind, expense }) => [kind, expense?.id])).toEqual([['may_be_improvement', roof.id]]);
  });

  it('asks about an improvement that sounds like a repair', () => {
    // #given
    const fence = spent({ category: 'improvement', description: 'Repaired the fence', cents: 3_100_00 });

    // #then
    expect(kinds(check([fence], { properties: [{ ...HOUSE, buildingCents: null }] }))).toEqual([
      'may_be_repair',
    ]);
  });

  it('counts improvements without a receipt, but not the ones that never had one', () => {
    // #given
    const deck = {
      category: 'improvement',
      description: 'Deck',
      cents: 9_000_00,
      hasReceipt: false,
    } as const;

    // #when
    const checks = check([spent(deck), spent({ ...deck, noReceipt: true })]);

    // #then
    expect(checks.map(({ title }) => title)).toEqual(['Cypress Dr: 1 improvement without a receipt']);
  });

  it('asks which property a shared cost is for', () => {
    // #when
    const checks = check([spent({ propertyId: null, cents: 240_00, category: 'management_fees' })]);

    // #then
    expect(checks.map(({ title }) => title)).toEqual(['1 expense shared by all, $240.00']);
  });

  it('points out what an owner still has to say before depreciation works', () => {
    // #when
    const [first] = check([], {
      properties: [{ ...HOUSE, missing: ['land_share', 'date'], buildingCents: null }],
    });

    // #then
    expect(first?.words).toContain('how much of that was land and the day it was first ready to rent');
  });

  it('notices when a small landlord could deduct the improvements now', () => {
    // #given
    const heater = spent({ category: 'improvement', description: 'Water heater', cents: 3_100_00 });

    // #when
    const small = check([heater]);
    const big = check([heater, spent({ cents: 2_000_00 })]);

    // #then
    expect([kinds(small), kinds(big)]).toEqual([['small_landlord'], []]);
  });

  it('adds up small improvements that could be deducted right away', () => {
    // #given
    const fan = { category: 'improvement', description: 'Ceiling fan', cents: 400_00 } as const;

    // #when
    const checks = check([spent(fan), spent(fan)], { properties: [{ ...HOUSE, buildingCents: null }] });

    // #then
    expect(checks.map(({ title }) => title)).toEqual(['2 improvements of $2,500 or less']);
  });

  describe('people who may need a 1099', () => {
    const MIGUEL = { vendor: 'Miguel Ortiz', cents: 1_000_00 } as const;

    it('adds up what one person was paid, however the name was typed', () => {
      // #when
      const checks = check([spent(MIGUEL), spent({ ...MIGUEL, vendor: 'miguel ortiz ' })]);

      // #then
      expect(checks.map(({ title }) => title)).toEqual(['Miguel Ortiz: do they need a 1099?']);
    });

    it('stays quiet below $2,000', () => {
      expect(check([spent({ ...MIGUEL, cents: 1_999_99 })])).toEqual([]);
    });

    it('doesn’t count supplies', () => {
      expect(check([spent({ vendor: 'Home Depot', category: 'supplies', cents: 4_000_00 })])).toEqual([]);
    });
  });
});

describe('IRS dates and amounts', () => {
  it.each([
    [2025, 600_00],
    [2026, 2_000_00],
  ])('asks for a 1099-NEC in %i from %i cents', (year, cents) => {
    expect(contractorThreshold(year)).toBe(cents);
  });

  it.each([
    [2026, '2027-02-01'],
    [2027, '2028-01-31'],
    [2025, '2026-02-02'],
  ])('is due for %i on %s', (year, due) => {
    expect(contractorFormDue(year)).toBe(due);
  });
});

describe('filingFor', () => {
  const owner = (kind: OwnerShare['kind'], name = 'Oak Partners', percent = 100) => ({ kind, name, percent });

  it.each<[string, OwnerShare[], string]>([
    ['one person', [owner('person')], 'schedule_e'],
    ['a partnership', [owner('partnership')], 'form_8825'],
    ['an LLC, which may have one member or more', [owner('llc')], 'ask'],
    ['a corporation', [owner('corporation')], 'ask'],
    ['a trust', [owner('trust')], 'schedule_e'],
    ['nobody yet', [], 'schedule_e'],
  ])('sends %s to the right form', (_who, owners, form) => {
    expect(filingFor(owners).form).toBe(form);
  });

  it('has nothing to add for one person', () => {
    expect(filingFor([owner('person')]).words).toBeNull();
  });

  it('tells people who own it together to report their own part', () => {
    // #when
    const { words } = filingFor([owner('person', 'Sam', 60), owner('person', 'Alex', 40)]);

    // #then
    expect(words).toContain('Sam 60% and Alex 40%');
  });
});

describe('personalUseWords', () => {
  it('says nothing when the owner never stayed', () => {
    expect(personalUseWords(365, 0)).toBeNull();
  });

  it('gives the IRS’s own example, 7 days of 70', () => {
    expect(personalUseWords(63, 7)).toContain('7 of 70 days. In most cases 10%');
  });

  it('says to leave out a home rented for less than 15 days', () => {
    expect(personalUseWords(12, 200)).toContain('leave both the rent and the costs off');
  });

  it('says when it counts as a home', () => {
    expect(personalUseWords(200, 30)).toContain('counts as your home');
  });
});
