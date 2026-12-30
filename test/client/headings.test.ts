import { describe, expect, it } from 'vitest';
import {
  adsHeading,
  billsHeading,
  keptHeading,
  papersHeading,
  photosHeading,
  rentHeading,
  repairsHeading,
  spentHeading,
} from '../../src/client/headings.ts';
import type { Bill, Lease, ListingDetail } from '../../src/shared/records.ts';
import type { Repair } from '../../src/shared/repairs.ts';
import type { Signing } from '../../src/shared/signing.ts';

const TODAY = '2026-12-26';

describe('the top of the rent', () => {
  const lease = (balance: string, more: Partial<Lease> = {}) =>
    ({ balance, startsOn: '2026-01-01', leftOn: null, renewedOn: null, ...more }) as Lease;

  it.each<[string, Lease[]]>([
    ['$2,195 isn’t in yet.', [lease('1450.00'), lease('745.00'), lease('-300.00')]],
    ['$300 isn’t in yet.', [lease('300.00', { leftOn: '2026-11-30' }), lease('0.00')]],
    ['Everybody has paid.', [lease('0.00'), lease('-20.00')]],
    ['Nobody rents from you right now.', [lease('0.00', { leftOn: '2026-11-30' })]],
  ])('says %s', (words, leases) => {
    expect(rentHeading(leases, TODAY)).toBe(words);
  });
});

describe('the top of the repairs', () => {
  const repair = (status: Repair['status']) => ({ status }) as Repair;

  it('counts what is left to fix', () => {
    const headings = [[], [repair('done')], [repair('new')], [repair('new'), repair('scheduled')]].map(
      repairsHeading,
    );
    expect(headings).toEqual(['Nothing to fix.', 'Nothing to fix.', '1 thing to fix.', '2 things to fix.']);
  });
});

describe('the top of the bills', () => {
  const bill = (dueOn: string, more: Partial<Bill> = {}) =>
    ({ title: 'HOA dues', dueOn, amount: '285.00', expenseId: null, paysItself: false, ...more }) as Bill;

  it.each<[string, Bill[]]>([
    ['Next: $285 by January 6.', [bill('2027-01-17', { amount: '2580.00' }), bill('2027-01-06')]],
    ['Next: Property tax by January 31.', [bill('2027-01-31', { title: 'Property tax', amount: null })]],
    ['$285 is due today.', [bill(TODAY)]],
    ['3 days late: HOA dues.', [bill('2026-12-23')]],
    ['Next: $285 by January 6.', [bill('2026-12-28', { paysItself: true }), bill('2027-01-06')]],
    ['Nothing to pay.', [bill('2026-12-28', { paysItself: true }), bill(TODAY, { expenseId: 'e1' })]],
  ])('says %s', (words, bills) => {
    expect(billsHeading(bills, TODAY)).toBe(words);
  });
});

describe('the top of what is kept', () => {
  const kept = (perMonth: string, year = 2026) => ({ year, all: { left: '0.00', perMonth } });

  it.each([
    ['You keep $410 a month.', kept('410.20')],
    ['Your rentals cost you $126 a month.', kept('-126.00')],
    ['You kept $395 a month in 2025.', kept('395.00', 2025)],
    ['Your rentals cost you $80 a month in 2025.', kept('-80.00', 2025)],
    ['No money in 2026 yet.', { year: 2026, all: null }],
  ])('says %s', (words, earnings) => {
    expect(keptHeading(earnings, 2026)).toBe(words);
  });
});

describe('the top of the papers', () => {
  const tenant = {
    name: 'Lee Ruiz',
    role: 'Tenant',
    email: 'lee@example.com',
    signedAt: null,
    declinedAt: null,
  };
  const owner = { ...tenant, name: 'Sam Rivera', role: 'Landlord', email: null };
  const signing = (signers: object[], more: object = {}) =>
    ({ status: 'out', expiresAt: '2027-01-20T00:00:00Z', signers, ...more }) as unknown as Signing;
  const signed = { ...tenant, signedAt: '2026-12-20T00:00:00Z' };

  it.each<[string, Signing[]]>([
    ['1 paper is out to sign.', [signing([tenant, owner])]],
    ['2 papers are out to sign.', [signing([tenant]), signing([tenant])]],
    ['1 paper waits for you to sign it.', [signing([signed, owner]), signing([tenant])]],
    ['2 papers wait for you to sign them.', [signing([signed, owner]), signing([signed, owner])]],
    ['Nothing is out to sign.', [signing([signed], { status: 'done' })]],
    ['Nothing is out to sign.', [signing([tenant], { expiresAt: '2026-12-01T00:00:00Z' })]],
  ])('says %s', (words, signings) => {
    expect(papersHeading(signings, new Date('2026-12-26T18:00:00Z'))).toBe(words);
  });
});

describe('the top of the photos', () => {
  it('counts them, as far as they are loaded', () => {
    expect([photosHeading(1, false), photosHeading(12, false), photosHeading(100, true)]).toEqual([
      '1 photo.',
      '12 photos.',
      'More than 100 photos.',
    ]);
  });

  it('says when there are none', () => {
    expect(photosHeading(0, false)).toBe('No photos yet.');
  });
});

describe('the top of what is for rent', () => {
  const ad = (more: object = {}) =>
    ({
      id: 'a1',
      rent: '1525.00',
      status: 'open',
      isOpen: false,
      posts: [],
      ...more,
    }) as unknown as ListingDetail;
  const nameFor = () => 'Unit C';

  it.each<[string, ListingDetail[]]>([
    ['Unit C, $1,525 a month.', [ad(), ad({ status: 'closed' })]],
    ['Unit C is for rent.', [ad({ rent: null })]],
    ['2 homes for rent.', [ad(), ad()]],
    ['Nothing is for rent.', [ad({ status: 'closed' })]],
  ])('says %s', (words, ads) => {
    expect(adsHeading(ads, nameFor)).toBe(words);
  });
});

describe('the top of the expenses', () => {
  it.each([
    ['$117,212 went out in 2026.', '117211.80', null],
    ['$40 came back in 2026.', '-40.00', null],
    ['Nothing spent in 2026 yet.', '0.00', null],
    ['$9,400 went out for Cedar in 2026.', '9400.00', 'Cedar'],
    ['Nothing spent for Cedar in 2026 yet.', '0.00', 'Cedar'],
    ['$40 came back for Cedar in 2026.', '-40.00', 'Cedar'],
  ])('says %s', (words, total, home) => {
    expect(spentHeading(total, 2026, home)).toBe(words);
  });
});
