import { beforeEach, describe, expect, it } from 'vitest';
import { asAgent, asPerson, createUser } from '../support.ts';
import { CREEK_HOUSE, seedCounty } from './homes.ts';

beforeEach(() => seedCounty());

describe('looking up an address before adding it', () => {
  it('finds what the county knows about it', async () => {
    const call = asPerson(await createUser());
    expect(await call('look_up_address', { street: '100 Test Creek Dr', zip: CREEK_HOUSE.zip })).toEqual([
      {
        county: CREEK_HOUSE.county,
        account: CREEK_HOUSE.account,
        address: CREEK_HOUSE.address,
        city: CREEK_HOUSE.city,
        zip: CREEK_HOUSE.zip,
        building: CREEK_HOUSE.building,
        livingArea: CREEK_HOUSE.livingArea,
        yearBuilt: CREEK_HOUSE.yearBuilt,
        marketValue: CREEK_HOUSE.marketValue,
      },
    ]);
  });

  it('finds nothing at an address the county doesn’t have', async () => {
    const call = asPerson(await createUser());
    expect(await call('look_up_address', { street: '1 Nowhere Ln', zip: '99999' })).toEqual([]);
  });

  it('finds nothing without county records, instead of failing', async () => {
    const call = asAgent(await createUser(), { tools: { counties: null } });
    expect(await call('look_up_address', { street: '100 Test Creek Dr', zip: CREEK_HOUSE.zip })).toEqual([]);
  });
});
