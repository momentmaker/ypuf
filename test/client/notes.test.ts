import { describe, expect, it } from 'vitest';
import type { Renters } from '../../src/client/answers.ts';
import {
  adsNote,
  bankNote,
  billsNote,
  keptNote,
  marksOf,
  rentNote,
  repairsNote,
  spentNote,
  taxesNote,
  toSignNote,
} from '../../src/client/notes.ts';
import type { Earnings } from '../../src/shared/earnings.ts';
import type { Asked } from '../../src/shared/home.ts';
import type { Bill, Lease, ListingDetail, YearSummary } from '../../src/shared/records.ts';
import type { Repair } from '../../src/shared/repairs.ts';
import type { Signing } from '../../src/shared/signing.ts';
import type { TaxOverview } from '../../src/shared/taxes.ts';

const TODAY = '2026-12-26';

const lease = (balance: string, more: Partial<Lease> = {}): Lease =>
  ({ balance, leftOn: null, startsOn: '2026-01-01', renewedOn: null, endsOn: null, ...more }) as Lease;
const bill = (dueOn: string, more: Partial<Bill> = {}): Bill =>
  ({ dueOn, title: 'Water', expenseId: null, paysItself: false, ...more }) as Bill;
const repair = (status: Repair['status']): Repair => ({ status, title: 'Sink' }) as Repair;
const ad = (status: ListingDetail['status'], isOpen = false, site?: string): ListingDetail =>
  ({ status, isOpen, posts: site ? [{ site, takenDownOn: null }] : [] }) as unknown as ListingDetail;
const signing = (status: Signing['status'], expiresAt = '2027-01-20T00:00:00Z'): Signing =>
  ({ status, expiresAt, signers: [{ signedAt: null }] }) as unknown as Signing;
const spent = (...properties: object[]): YearSummary =>
  ({ year: 2026, properties }) as unknown as YearSummary;
const taxed = (verdict: string): TaxOverview['properties'][number] =>
  ({
    case: { verdict },
    roll: { taxYear: 2026 },
    protests: [],
  }) as unknown as TaxOverview['properties'][number];

describe('what stands under a drawing', () => {
  it.each<[string, Lease[]]>([
    ['$2,195 unpaid', [lease('1450.00'), lease('745.00')]],
    ['$1,450 unpaid', [lease('0.00'), lease('1450.00', { leftOn: '2026-12-20' })]],
    ['All in', [lease('0.00'), lease('-20.00')]],
    ['$0.26 unpaid', [lease('0.26')]],
    ['', []],
  ])('for rent: %s', (words, leases) => {
    expect(rentNote(leases, TODAY)).toBe(words);
  });

  it('for rent says nothing good beside a lamp, such as when a lease ends', () => {
    expect(rentNote([lease('0.00')], TODAY, true)).toBe('');
    expect(rentNote([lease('745.00')], TODAY, true)).toBe('$745 unpaid');
  });

  it.each<[string, Bill[]]>([
    ['by January 6', [bill('2027-01-31'), bill('2027-01-06')]],
    ['2 days late', [bill('2026-12-24'), bill('2027-01-06')]],
    ['by January 31', [bill('2027-01-05', { paysItself: true }), bill('2027-01-31')]],
    ['', [bill('2026-12-01', { expenseId: 'e1' }), bill('2027-01-05', { paysItself: true })]],
  ])('for bills: %s', (words, bills) => {
    expect(billsNote(bills, TODAY)).toBe(words);
  });

  it.each<[string, Repair[]]>([
    ['2 to fix', [repair('new'), repair('scheduled'), repair('done')]],
    ['', [repair('done')]],
  ])('for repairs: %s', (words, repairs) => {
    expect(repairsNote(repairs)).toBe(words);
  });

  it.each<[string, ListingDetail[]]>([
    ['1 ad', [ad('closed'), ad('posted', true)]],
    ['2 ads', [ad('draft'), ad('closed', false, 'Zillow')]],
    ['', [ad('closed')]],
  ])('for homes to rent: %s', (words, listings) => {
    expect(adsNote(listings)).toBe(words);
  });

  it.each<[string, Signing[]]>([
    ['1 to sign', [signing('out'), signing('done')]],
    ['', [signing('done'), signing('out', '2026-12-01T00:00:00Z')]],
  ])('for papers: %s', (words, signings) => {
    expect(toSignNote(signings, new Date(`${TODAY}T18:00:00Z`))).toBe(words);
  });

  it.each<[string, Earnings['all']]>([
    ['$512 a month', { left: '6144.00', perMonth: '512.40' } as Earnings['all']],
    ['$88 short a month', { left: '-1056.00', perMonth: '-88.00' } as Earnings['all']],
    ['', null],
  ])('for what is left: %s', (words, all) => {
    expect(keptNote({ all })).toBe(words);
  });

  const one = { deductibleTotal: '1000.40', improvementTotal: '500.00', principalTotal: '0.00' };
  it.each<[string, YearSummary]>([
    ['$3,001', spent(one, one)],
    ['$120 back', spent({ ...one, deductibleTotal: '-120.00', improvementTotal: '0.00' })],
    ['', spent()],
  ])('for expenses: %s', (words, summary) => {
    expect(spentNote(summary)).toBe(words);
  });

  it.each<[string, TaxOverview['properties']]>([
    ['1 to protest', [taxed('protest'), taxed('fair')]],
    ['', [taxed('fair')]],
  ])('for property tax: %s', (words, properties) => {
    expect(taxesNote(properties)).toBe(words);
  });

  it('for bank lines', () => {
    expect([bankNote(1), bankNote(5), bankNote(0)]).toEqual(['1 line', '5 lines', '']);
  });
});

describe('the marks under a house', () => {
  const units = ['A', 'B', 'C'].map((name) => ({ id: name, name }));
  const lives = (unitId: string | null, more: Partial<Lease> = {}): Lease =>
    lease('0.00', {
      unitId,
      propertyId: 'p',
      renewsId: null,
      tenants: [{ name: 'Dana Ruiz' }] as Lease['tenants'],
      isLate: false,
      ...more,
    });
  const late = { balance: '745.00', isLate: true };
  const need = (kind: Asked['kind'], waitsUntil: string | null = null) => ({ kind, waitsUntil }) as Asked;
  const saying = (renters: Renters, ...needs: Asked[]) =>
    marksOf(renters, needs, TODAY).map(({ words, look }) => `${look}: ${words}`);

  it.each<[string, string[], Renters, Asked[]]>([
    ['nothing to do', ['good: Rent is in'], { units: [], leases: [lives(null)] }, []],
    ['one tenant who is late', ['lit: Late'], { units: [], leases: [lives(null, late)] }, [need('rent')]],
    [
      'one household that is late on two leases',
      ['lit: 1 late', 'plain: 2 empty'],
      {
        units,
        leases: [lives('A', { ...late, renewedOn: '2026-12-01' }), lives('A', { ...late, renewsId: 'r' })],
      },
      [need('rent')],
    ],
    [
      'somebody late who got a reminder yesterday',
      ['plain: Late'],
      { units: [], leases: [lives(null, late)] },
      [need('rent', '2026-12-29')],
    ],
    [
      'a bill and a paper',
      ['lit: 2 to do'],
      { units: [], leases: [lives(null)] },
      [need('bill'), need('signing')],
    ],
    [
      'somebody who wants a home that isn’t empty yet',
      ['lit: 1 to do'],
      { units: [], leases: [lives(null)] },
      [need('application')],
    ],
    [
      'late, broken, and empty units',
      ['lit: 2 late', 'lit: 1 to fix', 'plain: 1 empty', 'lit: 1 to do'],
      { units, leases: [lives('A', late), lives('B', late)] },
      [need('rent'), need('rent'), need('repair'), need('bill')],
    ],
    [
      'an empty unit that somebody wants',
      ['lit: 1 empty'],
      { units, leases: [lives('A'), lives('B')] },
      [need('application')],
    ],
    ['an empty home', ['plain: Empty'], { units: [], leases: [] }, []],
    [
      'a repair that can wait',
      ['good: Rent is in'],
      { units: [], leases: [lives(null)] },
      [need('repair', '2027-01-03')],
    ],
    [
      'rent that isn’t late yet',
      ['plain: Rent isn’t in yet'],
      { units: [], leases: [lives(null, { balance: '745.00' })] },
      [],
    ],
    [
      'somebody who moves in soon',
      ['plain: Dana moves in on January 15'],
      { units: [], leases: [lives(null, { startsOn: '2027-01-15' })] },
      [],
    ],
  ])('with %s', (_, marks, renters, needs) => {
    expect(saying(renters, ...needs)).toEqual(marks);
  });
});
