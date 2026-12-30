import { describe, expect, it } from 'vitest';
import { knownIn, pagesFor, searchWords } from '../../../src/client/box/look.ts';
import type { Place } from '../../../src/client/box/named.ts';
import type { Lease } from '../../../src/shared/records.ts';

const FOURTH: Place = {
  propertyId: 'fourth',
  clusterId: 'c',
  name: 'Fourth Street',
  street: '1204 Fourth Street',
  units: [
    { id: 'a', name: 'A' },
    { id: 'c', name: 'C' },
  ],
};
const CEDAR: Place = {
  propertyId: 'cedar',
  clusterId: 'c',
  name: 'Cedar townhouse',
  street: '88 Bend',
  units: [],
};
const MARCUS = {
  id: 'marcus',
  propertyId: 'fourth',
  unitId: 'a',
  tenants: [{ name: 'Marcus Bell', email: null, phone: null }],
  startsOn: '2026-01-01',
  leftOn: null,
  renewedOn: null,
} as Lease;
const BOOKS = { today: '2026-12-26', places: [FOURTH, CEDAR], leases: [MARCUS] };

describe('what the box knows right away', () => {
  it.each([
    ['Marcus', ['marcus'], []],
    ['Marcus is late', ['marcus'], []],
    ['Cedar', [], ['cedar']],
    ['unit A', ['marcus'], ['fourth']],
    ['Fourth Street', ['marcus'], ['fourth']],
    ['Home Depot', [], []],
  ])('finds who and where in “%s”', (words, leases, places) => {
    const known = knownIn(words, BOOKS);
    expect([known.leases.map(({ id }) => id), known.places.map(({ propertyId }) => propertyId)]).toEqual([
      leases,
      places,
    ]);
  });

  it('has nobody in it who left', () => {
    const left = { ...MARCUS, leftOn: '2026-06-01' };
    expect(knownIn('unit A', { ...BOOKS, leases: [left] }).leases).toEqual([]);
  });
});

describe('a page by its name', () => {
  const paths = (words: string, canWrite = true) =>
    pagesFor(words, { ...BOOKS, canWrite }).map(({ to }) => to);

  it.each([
    ['What each one makes', '/earnings'],
    ['Photos and files', '/files'],
    ['From your bank', '/rent/bank'],
    ['What ypuf does', '/by-itself'],
    ['What your AI did', '/ai-changes'],
    ['照片和文件', '/files'],
    ['文件', '/files'],
    ['每套赚多少', '/earnings'],
    ['银行流水', '/rent/bank'],
  ])('finds a page by the name at its top: %s', (words, to) => {
    expect(pagesFor(words, { ...BOOKS, canWrite: true }).map((page) => page.to)).toContain(to);
  });

  it.each([
    ['settings', '/settings'],
    ['sett', '/settings'],
    ['language', '/settings'],
    ['tax time', '/tax-time'],
    ['schedule e', '/tax-time'],
    ['backup', '/backup'],
    ['bank', '/rent/bank'],
    ['yard sign', '/listings'],
    ['your week', '/report'],
    ['calendar', '/ahead'],
    ['what’s ahead', '/ahead'],
    ['add a property', '/properties/new'],
    ['new lease', '/leases/new'],
  ])('finds the one for “%s”', (words, path) => {
    expect(paths(words)[0]).toBe(path);
  });

  it('starts a lease for the rental that the words name', () => {
    expect(paths('new lease unit C')).toEqual(['/leases/new?property=fourth&unit=c']);
  });

  it.each(['', 'a', 'Marcus', 'Home Depot', 'a tax on the moon'])('finds none for “%s”', (words) => {
    expect(paths(words)).toEqual([]);
  });

  it('leaves out what somebody who only looks can’t do', () => {
    expect(paths('new lease', false)).toEqual([]);
  });
});

describe('what the box looks for', () => {
  it.each([
    ['how much did I spend at Home Depot?', 'Home Depot'],
    ['Home Depot, Cedar', 'Home Depot Cedar'],
    ['show me the water bills', 'water bills'],
    ['how much did I spend at Home Depot in 2026', 'Home Depot 2026'],
    ['86.42', '86.42'],
    ['$1,450.00', '$1,450.00'],
    ['(512) 555-0110', '(512) 555-0110'],
    ['Who is it', 'Who is it'],
    ['水费', '水费'],
  ])('takes the small words out of “%s”', (typed, words) => {
    expect(searchWords(typed)).toBe(words);
  });
});
