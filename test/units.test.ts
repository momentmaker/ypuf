import { describe, expect, it } from 'vitest';
import {
  asAgent,
  asPerson,
  type Caller,
  createUser,
  errorCode,
  errorMessage,
  propertyInput,
} from './support.ts';

const DUPLEX = {
  kind: 'multi_family',
  building: 'duplex',
  units: [{ name: 'A', bedrooms: 2, bathrooms: 1.5, squareFeet: 950 }, { name: 'B' }],
};

async function withDuplex() {
  const sam = await createUser();
  const call = asPerson(sam);
  const { id: propertyId } = await call('create_property', propertyInput(sam.clusterId, DUPLEX));
  const { units } = await call('get_property', { propertyId });
  return { sam, call, propertyId, first: units[0], second: units[1] };
}

const namesAt = async (call: Caller, propertyId: string): Promise<string[]> =>
  (await call('get_property', { propertyId })).units.map(({ name }: { name: string }) => name);

describe('units', () => {
  it('come with the property, in order', async () => {
    // #given
    const { call, propertyId } = await withDuplex();
    // #when
    const property = await call('get_property', { propertyId });
    // #then
    expect(property).toMatchObject({
      building: 'duplex',
      units: [
        { name: 'A', bedrooms: 2, bathrooms: 1.5, squareFeet: 950 },
        { name: 'B', bedrooms: null },
      ],
    });
  });

  it('use one place in the property limit, however many there are', async () => {
    const { call } = await withDuplex();
    expect(await call('get_account')).toMatchObject({ propertiesUsed: 1 });
  });

  it('are none for a single home', async () => {
    const sam = await createUser();
    const { id: propertyId } = await asPerson(sam)('create_property', propertyInput(sam.clusterId));
    expect(await namesAt(asPerson(sam), propertyId)).toEqual([]);
  });

  it('can trade names, and keep who they are', async () => {
    // #given
    const { call, propertyId, first, second } = await withDuplex();
    // #when
    await call('set_units', {
      propertyId,
      units: [
        { unitId: first.id, name: 'B' },
        { unitId: second.id, name: 'A' },
      ],
    });
    // #then
    expect((await call('get_property', { propertyId })).units).toMatchObject([
      { id: first.id, name: 'B' },
      { id: second.id, name: 'A' },
    ]);
  });

  it('can grow, such as with a garage apartment', async () => {
    const { call, propertyId, first, second } = await withDuplex();
    await call('set_units', {
      propertyId,
      units: [
        { unitId: first.id, name: 'A' },
        { unitId: second.id, name: 'B' },
        { name: 'Garage apartment' },
      ],
    });
    expect(await namesAt(call, propertyId)).toEqual(['A', 'B', 'Garage apartment']);
  });

  it('are never dropped by leaving them out', async () => {
    const { call, propertyId, first } = await withDuplex();
    const attempt = call('set_units', { propertyId, units: [{ unitId: first.id, name: 'A' }] });
    expect(await errorMessage(attempt)).toBe('B is missing from the list. Use delete_unit to remove a unit.');
  });

  it('cannot share a name', async () => {
    const { call, propertyId, first, second } = await withDuplex();
    const attempt = call('set_units', {
      propertyId,
      units: [
        { unitId: first.id, name: 'A' },
        { unitId: second.id, name: 'a' },
      ],
    });
    expect(await errorCode(attempt)).toBe('invalid_input');
  });

  it('cannot be taken from another property', async () => {
    // #given
    const { call, propertyId, first, second } = await withDuplex();
    const other = await withDuplex();
    // #when
    const attempt = call('set_units', {
      propertyId,
      units: [
        { unitId: first.id, name: 'A' },
        { unitId: second.id, name: 'B' },
        { unitId: other.first.id, name: 'Mine now' },
      ],
    });
    // #then
    expect(await errorCode(attempt)).toBe('not_found');
    expect(await namesAt(other.call, other.propertyId)).toEqual(['A', 'B']);
  });

  it('wait for a person when an agent removes one', async () => {
    const { sam, call, propertyId, second } = await withDuplex();
    const parked = await asAgent(sam)('delete_unit', { unitId: second.id });
    expect(parked).toMatchObject({
      status: 'needs_approval',
      summary: 'Delete unit B at 100 Test Creek Dr, Round Rock',
    });
    expect(await namesAt(call, propertyId)).toEqual(['A', 'B']);
  });

  it('come along when a drafted property is added', async () => {
    // #given
    const sam = await createUser();
    const { clusterId } = sam;
    const { clusterId: _, ...property } = propertyInput(clusterId, DUPLEX);
    await asAgent(sam)('draft_records', { clusterId, properties: [{ name: 'The duplex', ...property }] });
    const call = asPerson(sam);
    const { properties } = await call('list_drafts', { clusterId });
    // #when
    await call('decide_drafts', { clusterId, add: [properties[0].id] });
    // #then
    const [added] = await call('list_properties', { clusterId });
    expect(added.units.map(({ name }: { name: string }) => name)).toEqual(['A', 'B']);
  });
});
