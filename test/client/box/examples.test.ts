import { afterEach, describe, expect, it } from 'vitest';
import { examplesFor } from '../../../src/client/box/examples.ts';
import type { Books } from '../../../src/client/box/heard.ts';
import type { Place } from '../../../src/client/box/named.ts';
import { understand } from '../../../src/client/box/understand.ts';
import type { Lease } from '../../../src/shared/records.ts';
import { speak } from '../../../src/shared/translate.ts';
import { zh } from '../../../src/shared/zh.ts';

const FOURTH: Place = {
  propertyId: 'fourth',
  clusterId: 'c',
  name: 'Fourth Street',
  street: '1204 Fourth Street',
  units: [{ id: 'b', name: 'B' }],
};
const MARCUS = {
  id: 'marcus',
  clusterId: 'c',
  propertyId: 'fourth',
  unitId: 'b',
  place: 'Fourth Street, Unit B',
  tenants: [{ name: 'Marcus Bell', email: null, phone: null }],
  startsOn: '2026-01-01',
  leftOn: null,
  renewedOn: null,
  rent: '1450',
  balance: '745',
  deposit: '0',
} as Lease;
const BOOKS: Books = {
  today: '2026-12-26',
  places: [FOURTH],
  leases: [MARCUS],
  bills: [],
  past: [],
  names: [],
};

describe('examples to try in the box', () => {
  afterEach(() => speak(null));

  it('have the owner’s own people and places in them', () => {
    expect(examplesFor(BOOKS)).toEqual([
      'Marcus paid 745',
      '84.12 Home Depot, Fourth Street',
      'The sink leaks in Unit B',
    ]);
  });

  it('leave out what isn’t there yet', () => {
    const cedar = { ...FOURTH, name: 'Cedar townhouse', units: [] };
    expect(examplesFor({ ...BOOKS, places: [cedar], leases: [] })).toEqual([
      '84.12 Home Depot, Cedar townhouse',
      'The sink leaks at Cedar townhouse',
    ]);
  });

  it('are none without a rental', () => {
    expect(examplesFor({ ...BOOKS, places: [], leases: [] })).toEqual([]);
  });

  it.each([
    ['English', null],
    ['Chinese', zh],
  ])('are all understood in %s', (_, words) => {
    speak(words);
    const read = examplesFor(BOOKS).map((example) => understand(example, BOOKS)[0]?.change?.as);
    expect(read).toEqual(['rent', 'expense', 'repair']);
  });
});
