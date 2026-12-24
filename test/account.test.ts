import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { JPEG } from './samples.ts';
import { addMember, asPerson, createUser, errorCode, propertyInput, sendFile } from './support.ts';

async function countRows(table: string, column: string, value: string): Promise<number> {
  const row = await env.DB.prepare(`SELECT count(*) AS count FROM ${table} WHERE ${column} = ?`)
    .bind(value)
    .first<{ count: number }>();
  return row?.count ?? -1;
}

describe('deleting an account', () => {
  it('removes the person, their own clusters, files, and history', async () => {
    const sam = await createUser();
    const call = asPerson(sam);
    await call('create_property', propertyInput(sam.clusterId));
    const { uploadUrl } = await call('create_upload', {
      clusterId: sam.clusterId,
      kind: 'document',
      name: 'Lease.jpg',
    });
    const file = await sendFile(uploadUrl, JPEG);
    const extra = await call('create_cluster', { name: 'Temporary' });
    await call('delete_cluster', { clusterId: extra.id });

    await call('delete_account');

    expect(await countRows('"user"', 'id', sam.id)).toBe(0);
    expect(await countRows('clusters', 'id', sam.clusterId)).toBe(0);
    expect(await countRows('properties', 'cluster_id', sam.clusterId)).toBe(0);
    expect(await env.FILES.head(file.id)).toBeNull();
    const orphans = await env.DB.prepare(
      'SELECT count(*) AS count FROM activity_log WHERE user_id IS NULL AND cluster_id IS NULL',
    ).first<{ count: number }>();
    expect(orphans?.count).toBe(0);
  });

  it("keeps what they added to someone else's cluster", async () => {
    const sam = await createUser();
    const ana = await createUser('Ana');
    await addMember(sam.clusterId, ana, 'manager');
    const property = await asPerson(ana)('create_property', propertyInput(sam.clusterId));
    await asPerson(ana)('delete_account');
    expect(await asPerson(sam)('get_property', { propertyId: property.id })).toMatchObject({
      accountId: null,
    });
  });

  it('is refused while others depend on them as the only admin', async () => {
    const sam = await createUser();
    const ana = await createUser('Ana');
    await addMember(sam.clusterId, ana, 'viewer');
    expect(await errorCode(asPerson(sam)('delete_account'))).toBe('conflict');
    expect(await countRows('"user"', 'id', sam.id)).toBe(1);
    expect(await countRows('clusters', 'id', sam.clusterId)).toBe(1);
  });
});
