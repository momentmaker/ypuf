import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { limitSql } from '../scripts/limit-sql.ts';
import { addMember, asPerson, createUser, errorCode, errorMessage, NOW, propertyInput } from './support.ts';

describe('property limit', () => {
  it('allows three properties and refuses the fourth', async () => {
    const sam = await createUser();
    const call = asPerson(sam);
    for (let i = 0; i < 3; i++) await call('create_property', propertyInput(sam.clusterId));
    expect(await errorCode(call('create_property', propertyInput(sam.clusterId)))).toBe('limit_reached');
    expect(await call('list_properties', { clusterId: sam.clusterId })).toHaveLength(3);
  });

  it('says how to ask for more', async () => {
    const sam = await createUser();
    const call = asPerson(sam, { vars: { PROPERTY_LIMIT: '0' } as never });
    const message = await errorMessage(call('create_property', propertyInput(sam.clusterId)));
    expect(message).toContain('more@example.com');
    expect((await call('get_account')).contactEmail).toBe('more@example.com');
  });

  it('holds when properties are added at the same moment', async () => {
    const sam = await createUser();
    const call = asPerson(sam);
    await Promise.allSettled(
      Array.from({ length: 8 }, () => call('create_property', propertyInput(sam.clusterId))),
    );
    expect(await call('list_properties', { clusterId: sam.clusterId })).toHaveLength(3);
  });

  it('counts across every cluster', async () => {
    const sam = await createUser();
    const call = asPerson(sam);
    const second = await call('create_cluster', { name: 'Lake houses' });
    for (let i = 0; i < 3; i++) await call('create_property', propertyInput(second.id));
    expect(await errorCode(call('create_property', propertyInput(sam.clusterId)))).toBe('limit_reached');
  });

  it("uses the limit of the person adding it, not the cluster's admin", async () => {
    const sam = await createUser();
    const ana = await createUser('Ana');
    await addMember(sam.clusterId, ana, 'manager');
    for (let i = 0; i < 3; i++) await asPerson(sam)('create_property', propertyInput(sam.clusterId));
    await asPerson(ana)('create_property', propertyInput(sam.clusterId));
    expect(await asPerson(sam)('list_properties', { clusterId: sam.clusterId })).toHaveLength(4);
  });

  it('can be raised by hand for one account', async () => {
    const sam = await createUser();
    const call = asPerson(sam);
    await env.DB.prepare(limitSql(sam.email, '5', NOW)).run();
    for (let i = 0; i < 5; i++) await call('create_property', propertyInput(sam.clusterId));
    expect(await errorCode(call('create_property', propertyInput(sam.clusterId)))).toBe('limit_reached');
    expect(await call('get_account')).toMatchObject({ propertyLimit: 5, propertiesUsed: 5 });
  });

  it('refuses to put anything but an email and a number into the command', () => {
    expect(() => limitSql("x'; DROP TABLE properties; --", '5', NOW)).toThrow('Not an email');
    expect(() => limitSql('sam@example.com', '5; DROP TABLE properties', NOW)).toThrow('Not a whole number');
    expect(limitSql("o'neil@example.com", '5', NOW)).toContain("'o''neil@example.com'");
  });

  it('can be switched off by a self-hosted install', async () => {
    const sam = await createUser();
    const call = asPerson(sam, { vars: { PROPERTY_LIMIT: 'unlimited' } as never });
    for (let i = 0; i < 5; i++) await call('create_property', propertyInput(sam.clusterId));
    expect(await call('get_account')).toMatchObject({ propertyLimit: null, propertiesUsed: 5 });
  });

  it('frees a place when a property is deleted', async () => {
    const sam = await createUser();
    const call = asPerson(sam);
    const first = await call('create_property', propertyInput(sam.clusterId));
    for (let i = 0; i < 2; i++) await call('create_property', propertyInput(sam.clusterId));
    await call('delete_property', { propertyId: first.id });
    expect(await errorCode(call('create_property', propertyInput(sam.clusterId)))).toBe('no error');
  });
});

describe('transferring a property', () => {
  it('moves it to the other person and their limit', async () => {
    const sam = await createUser();
    const ana = await createUser('Ana');
    await addMember(sam.clusterId, ana, 'manager');
    const property = await asPerson(ana)('create_property', propertyInput(sam.clusterId));
    await asPerson(sam)('transfer_property', { propertyId: property.id, toUserId: sam.id });
    expect(await asPerson(ana)('get_account')).toMatchObject({ propertiesUsed: 0 });
    expect(await asPerson(sam)('get_account')).toMatchObject({ propertiesUsed: 1 });
  });

  it('is refused when the other person has no room', async () => {
    const sam = await createUser();
    const ana = await createUser('Ana');
    await addMember(sam.clusterId, ana, 'manager');
    for (let i = 0; i < 3; i++) await asPerson(ana)('create_property', propertyInput(ana.clusterId));
    const property = await asPerson(sam)('create_property', propertyInput(sam.clusterId));
    const attempt = asPerson(sam)('transfer_property', { propertyId: property.id, toUserId: ana.id });
    expect(await errorCode(attempt)).toBe('limit_reached');
  });

  it('is refused for someone outside the cluster', async () => {
    const sam = await createUser();
    const stranger = await createUser('Stranger');
    const property = await asPerson(sam)('create_property', propertyInput(sam.clusterId));
    const attempt = asPerson(sam)('transfer_property', { propertyId: property.id, toUserId: stranger.id });
    expect(await errorCode(attempt)).toBe('not_found');
  });
});

describe('property details', () => {
  it('keeps what was entered', async () => {
    const sam = await createUser();
    const call = asPerson(sam);
    const created = await call(
      'create_property',
      propertyInput(sam.clusterId, {
        bedrooms: 3,
        bathrooms: 2.5,
        purchasePrice: '315000.50',
        county: 'Williamson',
      }),
    );
    expect(await call('get_property', { propertyId: created.id })).toMatchObject({
      street: '100 Test Creek Dr',
      bedrooms: 3,
      bathrooms: 2.5,
      purchasePrice: '315000.50',
      county: 'Williamson',
    });
  });

  it('changes only the fields that were sent', async () => {
    const sam = await createUser();
    const call = asPerson(sam);
    const { id } = await call(
      'create_property',
      propertyInput(sam.clusterId, { bedrooms: 3, notes: 'Gate code' }),
    );
    await call('update_property', { propertyId: id, bedrooms: 4, notes: null });
    expect(await call('get_property', { propertyId: id })).toMatchObject({
      bedrooms: 4,
      notes: null,
      city: 'Round Rock',
    });
  });

  it('refuses an update with nothing in it', async () => {
    const sam = await createUser();
    const call = asPerson(sam);
    const { id } = await call('create_property', propertyInput(sam.clusterId));
    expect(await errorCode(call('update_property', { propertyId: id }))).toBe('invalid_input');
  });

  it('refuses fields it does not know', async () => {
    const sam = await createUser();
    const attempt = asPerson(sam)(
      'create_property',
      propertyInput(sam.clusterId, { accountId: 'someone-else' }),
    );
    expect(await errorCode(attempt)).toBe('invalid_input');
  });
});

describe('owners', () => {
  it('splits a property between an LLC and a person', async () => {
    const sam = await createUser();
    const call = asPerson(sam);
    const { id: propertyId } = await call('create_property', propertyInput(sam.clusterId));
    const llc = await call('create_owner', { clusterId: sam.clusterId, name: 'Creek LLC', kind: 'llc' });
    const person = await call('create_owner', { clusterId: sam.clusterId, name: 'Sam', kind: 'person' });
    await call('set_property_owners', {
      propertyId,
      owners: [
        { ownerId: llc.id, percent: 66.67 },
        { ownerId: person.id, percent: 33.33 },
      ],
    });
    const property = await call('get_property', { propertyId });
    expect(property.owners).toEqual([
      { ownerId: llc.id, name: 'Creek LLC', kind: 'llc', percent: 66.67 },
      { ownerId: person.id, name: 'Sam', kind: 'person', percent: 33.33 },
    ]);
  });

  it('replaces the earlier split', async () => {
    const sam = await createUser();
    const call = asPerson(sam);
    const { id: propertyId } = await call('create_property', propertyInput(sam.clusterId));
    const llc = await call('create_owner', { clusterId: sam.clusterId, name: 'Creek LLC', kind: 'llc' });
    await call('set_property_owners', { propertyId, owners: [{ ownerId: llc.id, percent: 100 }] });
    await call('set_property_owners', { propertyId, owners: [] });
    expect((await call('get_property', { propertyId })).owners).toEqual([]);
  });

  it('refuses more than 100 percent', async () => {
    const sam = await createUser();
    const call = asPerson(sam);
    const { id: propertyId } = await call('create_property', propertyInput(sam.clusterId));
    const a = await call('create_owner', { clusterId: sam.clusterId, name: 'A', kind: 'person' });
    const b = await call('create_owner', { clusterId: sam.clusterId, name: 'B', kind: 'person' });
    const attempt = call('set_property_owners', {
      propertyId,
      owners: [
        { ownerId: a.id, percent: 60 },
        { ownerId: b.id, percent: 40.01 },
      ],
    });
    expect(await errorCode(attempt)).toBe('invalid_input');
  });

  it("refuses an owner from another person's cluster", async () => {
    const sam = await createUser();
    const ana = await createUser('Ana');
    const { id: propertyId } = await asPerson(sam)('create_property', propertyInput(sam.clusterId));
    const foreign = await asPerson(ana)('create_owner', {
      clusterId: ana.clusterId,
      name: 'Ana',
      kind: 'person',
    });
    const attempt = asPerson(sam)('set_property_owners', {
      propertyId,
      owners: [{ ownerId: foreign.id, percent: 100 }],
    });
    expect(await errorCode(attempt)).toBe('not_found');
  });
});
