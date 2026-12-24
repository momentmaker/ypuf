import { describe, expect, it } from 'vitest';
import { expensesPath } from '../../src/client/links.ts';
import { addUp, irsWay, yourWay } from '../../src/client/spending.ts';
import type { PropertySummary } from '../../src/shared/records.ts';

const MAPLE: PropertySummary = {
  propertyId: 'maple',
  property: '1 Maple St, Austin',
  lines: [
    { category: 'cleaning_maintenance', label: 'Cleaning', scheduleELine: '7', total: '100.00' },
    { category: 'repairs', label: 'Repairs', scheduleELine: '14', total: '65.00' },
    { category: 'principal', label: 'Loan principal', scheduleELine: null, total: '430.00' },
  ],
  names: [
    {
      nameId: null,
      category: 'principal',
      label: 'Loan principal',
      categories: ['principal'],
      total: '430.00',
    },
    {
      nameId: 'n1',
      category: null,
      label: 'Pool guy',
      categories: ['repairs', 'cleaning_maintenance'],
      total: '140.00',
    },
    { nameId: null, category: 'repairs', label: 'Repairs', categories: ['repairs'], total: '25.00' },
  ],
  deductibleTotal: '165.00',
  improvementTotal: '0.00',
  principalTotal: '430.00',
};

const OAK: PropertySummary = {
  propertyId: 'oak',
  property: '2 Oak St, Austin',
  lines: [{ category: 'cleaning_maintenance', label: 'Cleaning', scheduleELine: '7', total: '900.00' }],
  names: [
    {
      nameId: 'n1',
      category: null,
      label: 'Pool guy',
      categories: ['cleaning_maintenance'],
      total: '900.00',
    },
  ],
  deductibleTotal: '900.00',
  improvementTotal: '0.00',
  principalTotal: '0.00',
};

const EMPTY = undefined;

describe('the IRS way', () => {
  const { rows, totals } = irsWay([MAPLE, EMPTY, OAK]);

  it('has a row for each line that was used', () => {
    expect(rows.map(({ line, amounts }) => [line, amounts])).toEqual([
      ['7', ['100.00', null, '900.00']],
      ['14', ['65.00', null, null]],
    ]);
  });

  it('keeps loan principal out of what is deducted', () => {
    expect(totals.map(({ label, amounts }) => [label, amounts])).toEqual([
      ['To deduct', ['165.00', null, '900.00']],
      ['Loan principal and escrow, not deducted', ['430.00', null, null]],
    ]);
  });
});

describe('the owner’s way', () => {
  const { rows, totals } = yourWay([MAPLE, EMPTY, OAK]);

  it('has a row for each name, largest first, with its lines on the form', () => {
    expect(rows.map(({ label, line, amounts }) => [label, line, amounts])).toEqual([
      ['Pool guy', 'Lines 7 and 14', ['140.00', null, '900.00']],
      ['Loan principal', 'Not deducted, not named yet', ['430.00', null, null]],
      ['Repairs', 'Line 14, not named yet', ['25.00', null, null]],
    ]);
  });

  it('adds up to everything that was spent', () => {
    expect(totals[0]?.amounts).toEqual(['595.00', null, '900.00']);
  });

  it('opens to the same expenses', () => {
    const where = { cluster: 'c1', year: 2026, property: 'maple' };
    expect(rows.map(({ filter }) => expensesPath({ ...where, ...filter }))).toEqual([
      '/expenses?cluster=c1&year=2026&property=maple&name=n1',
      '/expenses?cluster=c1&year=2026&property=maple&category=principal&name=none',
      '/expenses?cluster=c1&year=2026&property=maple&category=repairs&name=none',
    ]);
  });
});

it('adds up only what is there', () => {
  expect(addUp([null, '1.10', '2.20'])).toBe('3.30');
});
