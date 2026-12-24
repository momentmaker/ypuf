import { env } from 'cloudflare:workers';
import { strFromU8, unzipSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';
import type { DemoBase } from '../src/server/demo/account.ts';
import { refreshSample } from '../src/server/demo/sample.ts';
import { CLUSTER_TABLES, exportEverything } from '../src/server/export.ts';
import { sweepDeletedFiles } from '../src/server/files.ts';
import { fetchFileToCome, receiveFileToCome } from '../src/server/restore/files.ts';
import { IS_LEFT_OUT, TABLES, type TableName } from '../src/server/restore/tables.ts';
import { FakeBucket } from './fake-bucket.ts';
import { HTML, JPEG, PDF } from './samples.ts';
import {
  addMember,
  asPerson,
  contextFor,
  createUser,
  errorCode,
  errorMessage,
  leaseInput,
  NOW,
  propertyInput,
  sendFile,
  type TestUser,
} from './support.ts';

type Row = Record<string, string | number | null>;
type ClusterFile = { id: string; name: string } & Record<string, Row[]>;
type Backup = {
  accountId: string;
  folder: string | null;
  cluster: ClusterFile;
};

const personal = (user: TestUser, tools = {}) => ({
  ...contextFor({ userId: user.id, agentName: null, canWrite: true }),
  ...tools,
});

/** What the page sends after it has opened the ZIP. */
async function backupOf(user: TestUser, clusterId = user.clusterId): Promise<Backup> {
  const zip = await (await exportEverything(personal(user))).arrayBuffer();
  return readBackup(
    strFromU8(unzipSync(new Uint8Array(zip))['everything.json'] ?? new Uint8Array()),
    clusterId,
  );
}

function readBackup(everything: string, clusterId: string): Backup {
  const { account, folder = null, clusters } = JSON.parse(everything);
  return {
    accountId: account.id,
    folder,
    cluster: clusters.find(({ id }: ClusterFile) => id === clusterId),
  };
}

async function setUp(name = 'Sam') {
  const sam = await createUser(name);
  const call = asPerson(sam);
  const { clusterId } = sam;
  const property = await call('create_property', propertyInput(clusterId));
  const upload = async (
    fileName: string,
    attachedTo: Record<string, unknown> = { propertyId: property.id },
  ) => {
    const { uploadUrl } = await call('create_upload', {
      clusterId,
      kind: 'photo',
      name: fileName,
      ...attachedTo,
    });
    return sendFile(uploadUrl, JPEG);
  };
  const spend = (overrides: Record<string, unknown> = {}) =>
    call('create_expense', {
      clusterId,
      propertyId: property.id,
      spentOn: '2026-06-15',
      amount: '45.10',
      category: 'repairs',
      ...overrides,
    });
  return { sam, call, clusterId, property, upload, spend };
}

async function recordsIn(clusterId: string): Promise<Record<string, Row[]>> {
  const tables = await env.DB.batch<Row>(
    CLUSTER_TABLES.map((table) =>
      env.DB.prepare(`SELECT * FROM ${table} WHERE cluster_id = ? ORDER BY rowid`).bind(clusterId),
    ),
  );
  return Object.fromEntries(CLUSTER_TABLES.map((table, i) => [table, tables[i]?.results ?? []]));
}

const inOrder = (rows: Row[] = []) => rows.map((row) => JSON.stringify(row)).sort();

describe('what a restore knows about', () => {
  const names = Object.keys(TABLES) as TableName[];

  it('covers every table in an export, or leaves it out on purpose', () => {
    expect([...names, ...IS_LEFT_OUT].sort()).toEqual([...CLUSTER_TABLES].sort());
  });

  it.each(names)('knows every column of %s', async (table) => {
    const { results } = await env.DB.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>();
    const notStored = { stickers: ['seal'], files: ['path'] }[table as string] ?? [];
    const known = Object.keys(TABLES[table].columns.shape).filter((column) => !notStored.includes(column));
    expect(known.sort()).toEqual(results.map(({ name }) => name).sort());
  });

  it.each(names)('knows what every row of %s hangs on', async (table) => {
    const { results } = await env.DB.prepare(`PRAGMA foreign_key_list(${table})`).all<{
      from: string;
      table: string;
      on_delete: string;
    }>();
    const pointing = (rule: string) =>
      Object.fromEntries(
        results
          .filter((link) => link.on_delete === rule && link.from !== 'cluster_id' && link.table !== 'user')
          .map((link) => [link.from, link.table]),
      );
    const { partOf = {}, pointsTo = {} } = TABLES[table];
    expect({ partOf, pointsTo }).toEqual({ partOf: pointing('CASCADE'), pointsTo: pointing('SET NULL') });
  });

  it.each(names)('puts back whatever %s hangs on first', (table) => {
    const { partOf = {}, pointsTo = {} } = TABLES[table];
    const others = [...Object.values(partOf), ...Object.values(pointsTo)].filter((other) => other !== table);
    const before = CLUSTER_TABLES.slice(0, CLUSTER_TABLES.indexOf(table));
    expect(others.filter((other) => !before.includes(other as never))).toEqual([]);
  });
});

describe('a cluster that is gone', () => {
  let before: Record<string, Row[]>;
  let after: Record<string, Row[]>;
  let clusterName: string | null;

  beforeAll(async () => {
    const nobody = { userId: '', agentName: null, canWrite: false };
    const { actor: _, ...base } = contextFor(nobody, new Date(), { DEMO: 'on' });
    const demo: DemoBase = { ...base, readPicture: async () => new Response(JPEG).body };
    await refreshSample(demo);
    const owner = await env.DB.prepare(
      `SELECT u.id, u.name, u.email, m.cluster_id AS clusterId
       FROM demo_accounts d JOIN "user" u ON u.id = d.user_id JOIN memberships m ON m.user_id = u.id
       WHERE d.kind = 'sample' ORDER BY d.created_at DESC LIMIT 1`,
    ).first<TestUser>();
    if (!owner) throw new Error('There is no sample');
    const call = asPerson(owner, { vars: { PROPERTY_LIMIT: '50' } as never });
    const [property] = await call('list_properties', { clusterId: owner.clusterId });
    await call('set_tax_days', { propertyId: property.id, year: 2026, daysRented: 300 });
    await call('set_tax_payer', { propertyId: property.id, lenderPays: true });
    await call('start_protest', { propertyId: property.id, taxYear: 2026 });
    before = await recordsIn(owner.clusterId);
    const backup = await backupOf(owner);
    const bytes = await Promise.all(
      (before.files ?? []).map(async ({ id }) => ({
        id: String(id),
        bytes: new Uint8Array((await (await env.FILES.get(String(id)))?.arrayBuffer()) ?? []),
      })),
    );
    await call('delete_cluster', { clusterId: owner.clusterId });
    await call('restore_backup', backup);
    for (const file of bytes) await receiveFileToCome(personal(owner), file.id, file.bytes);
    after = await recordsIn(owner.clusterId);
    clusterName = await env.DB.prepare('SELECT name FROM clusters WHERE id = ?')
      .bind(owner.clusterId)
      .first<string>('name');
  }, 60_000);

  const exact = (Object.keys(TABLES) as TableName[]).filter(
    (table) => !['house_rules', 'activity_log'].includes(table),
  );

  it.each(exact)('has the same %s as before', (table) => {
    expect(inOrder(after[table])).toEqual(inOrder(before[table]));
  });

  it('has its name', () => {
    expect(clusterName).not.toBeNull();
  });

  it('has something in almost every table, so that the comparison means something', () => {
    const empty = exact.filter((table) => before[table]?.length === 0);
    expect(empty).toEqual([]);
  });

  it('remembers who changed what, and that it was put back', () => {
    const old = inOrder(before.activity_log);
    const now = inOrder(after.activity_log);
    expect(now.filter((entry) => !old.includes(entry))).toEqual([
      expect.stringContaining('"operation":"restore_backup"'),
    ]);
  });
});

describe('a property that is gone from a cluster that is still there', () => {
  it('comes back with its records, and leaves everything else alone', async () => {
    // #given
    const { sam, call, clusterId, property, spend } = await setUp();
    const other = await call('create_property', propertyInput(clusterId, { street: '200 Other St' }));
    const expense = await spend();
    await call('create_lease', leaseInput(property.id));
    const backup = await backupOf(sam);
    const before = await recordsIn(clusterId);
    await call('delete_property', { propertyId: property.id });
    await call('update_property', { propertyId: other.id, nickname: 'The new name' });
    // #when
    await call('restore_backup', backup);
    // #then
    const after = await recordsIn(clusterId);
    expect(after.leases).toEqual(before.leases);
    expect(after.expenses?.map(({ id }) => id)).toEqual([expense.id]);
    expect(after.properties?.map(({ nickname }) => nickname).sort()).toEqual([null, 'The new name'].sort());
  });

  it('brings back the vendor and the owner it needs, once', async () => {
    // #given
    const { sam, call, clusterId, property } = await setUp();
    const llc = await call('create_owner', { clusterId, name: 'Creek LLC', kind: 'llc' });
    await call('set_property_owners', {
      propertyId: property.id,
      owners: [{ ownerId: llc.id, percent: 100 }],
    });
    const vendor = await call('create_vendor', { clusterId, name: 'Ace Plumbing' });
    await call('create_vendor', { clusterId, name: 'Nobody needs this one' });
    await call('create_repair', { propertyId: property.id, title: 'Leak', vendorId: vendor.id });
    const backup = await backupOf(sam);
    await call('delete_property', { propertyId: property.id });
    await env.DB.prepare('DELETE FROM vendors WHERE cluster_id = ?').bind(clusterId).run();
    // #when
    await call('restore_backup', backup);
    // #then
    const { vendors, owners, property_owners: shares } = await recordsIn(clusterId);
    expect(vendors?.map(({ name }) => name)).toEqual(['Ace Plumbing']);
    expect(owners).toHaveLength(1);
    expect(shares).toMatchObject([{ owner_id: llc.id, share_basis_points: 10_000 }]);
  });

  it('uses the expense name that is there now when it was made again', async () => {
    // #given
    const { sam, call, clusterId, property, spend } = await setUp();
    await spend({ name: 'Lawn' });
    const backup = await backupOf(sam);
    await call('delete_property', { propertyId: property.id });
    await env.DB.prepare('DELETE FROM expense_names WHERE cluster_id = ?').bind(clusterId).run();
    await call('create_expense', {
      clusterId,
      spentOn: '2026-12-01',
      amount: '5.00',
      category: 'other',
      name: 'lawn',
    });
    // #when
    await call('restore_backup', backup);
    // #then
    const { expense_names: names, expenses } = await recordsIn(clusterId);
    expect(names).toHaveLength(1);
    expect(expenses?.map(({ name_id }) => name_id)).toEqual([names?.[0]?.id, names?.[0]?.id]);
  });

  it('ties bank lines to its rent again, so that it isn’t written down twice', async () => {
    // #given
    const { sam, call, clusterId, property } = await setUp();
    const { id: leaseId } = await call('create_lease', leaseInput(property.id));
    const entry = await call('record_payment', { leaseId, paidOn: '2026-12-02', amount: '1850.00' });
    await env.DB.prepare(
      `INSERT INTO bank_lines (id, cluster_id, posted_on, description, amount_cents, occurrence, rent_entry_id, created_at)
       VALUES (?, ?, '2026-12-02', 'Zelle', 185000, 1, ?, ?)`,
    )
      .bind(crypto.randomUUID(), clusterId, entry.id, NOW.toISOString())
      .run();
    const backup = await backupOf(sam);
    await call('delete_property', { propertyId: property.id });
    // #when
    await call('restore_backup', backup);
    // #then
    expect((await recordsIn(clusterId)).bank_lines).toMatchObject([{ rent_entry_id: entry.id }]);
  });

  it('is not put back twice', async () => {
    const { sam, call, property } = await setUp();
    const backup = await backupOf(sam);
    await call('delete_property', { propertyId: property.id });
    await call('restore_backup', backup);
    expect(await errorCode(call('restore_backup', backup))).toBe('conflict');
  });
});

describe('looking at a backup first', () => {
  it('says what is gone and what is still here', async () => {
    // #given
    const { sam, call, clusterId, property, spend, upload } = await setUp();
    await call('create_property', propertyInput(clusterId, { street: '200 Other St' }));
    await spend();
    await call('create_lease', leaseInput(property.id));
    await upload('front.jpg');
    const backup = await backupOf(sam);
    await call('delete_property', { propertyId: property.id });
    // #when
    const look = await call('look_at_backup', backup);
    // #then
    expect(look).toMatchObject({
      state: 'here',
      rentals: [
        { street: '100 Test Creek Dr', isHere: false },
        { street: '200 Other St', isHere: true },
      ],
      leases: 1,
      expenses: 1,
      repairs: 0,
      files: 1,
      problem: null,
    });
  });

  it('changes nothing', async () => {
    const { sam, call, clusterId, property } = await setUp();
    const backup = await backupOf(sam);
    await call('delete_property', { propertyId: property.id });
    await call('look_at_backup', backup);
    expect((await recordsIn(clusterId)).properties).toEqual([]);
  });

  it('warns that there is no room for so many rentals', async () => {
    // #given
    const { sam, call, clusterId } = await setUp();
    for (const street of ['2 A St', '3 A St'])
      await call('create_property', propertyInput(clusterId, { street }));
    const backup = await backupOf(sam);
    await call('delete_cluster', { clusterId });
    const { id: another } = await call('create_cluster', { name: 'Another' });
    await call('create_property', propertyInput(another));
    // #when
    const { problem } = await call('look_at_backup', backup);
    // #then
    expect(problem).toContain('more@example.com');
    expect(await errorCode(call('restore_backup', backup))).toBe('limit_reached');
  });

  it('warns that there is no room for the files', async () => {
    const { sam, call, clusterId, upload } = await setUp();
    await upload('front.jpg');
    const backup = await backupOf(sam);
    await call('delete_cluster', { clusterId });
    const cramped = asPerson(sam, { vars: { STORAGE_LIMIT_MB: '0' } as never });
    expect(await errorCode(cramped('restore_backup', backup))).toBe('limit_reached');
  });
});

describe('the files of a backup', () => {
  async function loseEverything(meanwhile = async (_fileId: string) => {}) {
    const setup = await setUp();
    const { sam, call, clusterId, property, upload } = setup;
    const photo = await upload('front.jpg');
    await call('create_listing', { propertyId: property.id, photoIds: [photo.id] });
    const backup = await backupOf(sam);
    await call('delete_cluster', { clusterId });
    await meanwhile(photo.id);
    await call('restore_backup', backup);
    return { ...setup, photo, ctx: personal(sam) };
  }

  it('are not in the books until they arrive', async () => {
    const { call, clusterId, photo } = await loseEverything();
    expect((await recordsIn(clusterId)).files).toEqual([]);
    expect(await call('list_files_to_come')).toMatchObject({ files: [{ id: photo.id }], canFetch: false });
  });

  it('go back where they were, with the listings that show them', async () => {
    // #given
    const { call, clusterId, photo, property, ctx } = await loseEverything();
    // #when
    await receiveFileToCome(ctx, photo.id, JPEG);
    // #then
    const { files, listing_photos: shown } = await recordsIn(clusterId);
    expect(files).toMatchObject([{ id: photo.id, property_id: property.id, name: 'front.jpg' }]);
    expect(shown).toMatchObject([{ file_id: photo.id }]);
    expect((await call('list_files_to_come')).files).toEqual([]);
  });

  it('survive a sweep that hadn’t got to them yet', async () => {
    // #given
    const { photo, ctx } = await loseEverything(async (fileId) => {
      await env.DB.prepare('INSERT INTO deleted_files (id) VALUES (?)').bind(fileId).run();
    });
    // #when
    await receiveFileToCome(ctx, photo.id, JPEG);
    await sweepDeletedFiles(env.DB, env.FILES);
    // #then
    expect(await env.FILES.head(photo.id)).not.toBeNull();
  });

  it('can be sent twice without losing them', async () => {
    const { photo, ctx } = await loseEverything();
    await Promise.allSettled([
      receiveFileToCome(ctx, photo.id, JPEG),
      receiveFileToCome(ctx, photo.id, JPEG),
    ]);
    expect(await env.FILES.head(photo.id)).not.toBeNull();
  });

  it('can’t be swapped for something else', async () => {
    const { photo, ctx } = await loseEverything();
    expect(await errorCode(receiveFileToCome(ctx, photo.id, HTML))).toBe('invalid_input');
    expect(await errorCode(receiveFileToCome(ctx, photo.id, PDF))).toBe('invalid_input');
  });

  it('only come from the person who is putting them back', async () => {
    const { photo } = await loseEverything();
    const stranger = await createUser('Stranger');
    expect(await errorCode(receiveFileToCome(personal(stranger), photo.id, JPEG))).toBe('not_found');
  });

  it('can be given up on', async () => {
    const { call } = await loseEverything();
    await call('forget_files_to_come');
    expect((await call('list_files_to_come')).files).toEqual([]);
  });

  it('are forgotten along with the property they belong to', async () => {
    const { call, property } = await loseEverything();
    await call('delete_property', { propertyId: property.id });
    expect((await call('list_files_to_come')).files).toEqual([]);
  });
});

describe('a weekly backup', () => {
  const BUCKET = {
    address: 'https://s3.us-west-004.backblazeb2.com',
    bucket: 'rentals',
    keyId: 'the-key-id',
    secretKey: 'the-secret-key',
  };

  async function backUpAndLoseEverything() {
    const { sam, clusterId, upload } = await setUp();
    const photo = await upload('front.jpg');
    const bucket = new FakeBucket();
    const tools = { sendToBucket: bucket.send };
    const call = asPerson(sam, { tools });
    await call('connect_backup', BUCKET);
    await call('run_backup');
    const backup = readBackup(bucket.readRecord('Records/2026-12-23.zip', 'everything.json'), clusterId);
    await call('delete_cluster', { clusterId });
    return { sam, call, bucket, photo, backup, clusterId, tools };
  }

  it('gets its files from the bucket', async () => {
    // #given
    const { sam, call, photo, backup, clusterId, tools } = await backUpAndLoseEverything();
    await call('restore_backup', backup);
    expect(await call('list_files_to_come')).toMatchObject({ canFetch: true });
    // #when
    await fetchFileToCome(personal(sam, tools), photo.id);
    // #then
    expect((await recordsIn(clusterId)).files).toMatchObject([{ id: photo.id }]);
    expect(new Uint8Array((await (await env.FILES.get(photo.id))?.arrayBuffer()) ?? [])).toEqual(JPEG);
  });

  it('works for someone who starts over with the same bucket', async () => {
    // #given
    const { photo, backup, clusterId, tools } = await backUpAndLoseEverything();
    const again = await createUser('Again');
    const call = asPerson(again, { tools });
    await call('connect_backup', BUCKET);
    // #when
    await call('restore_backup', backup);
    await fetchFileToCome(personal(again, tools), photo.id);
    // #then
    expect((await recordsIn(clusterId)).files).toMatchObject([{ id: photo.id, account_id: again.id }]);
  });

  it('says when a file is no longer in the bucket', async () => {
    const { sam, call, bucket, photo, backup, tools } = await backUpAndLoseEverything();
    await call('restore_backup', backup);
    for (const path of bucket.objects.keys()) if (path.endsWith('front.jpg')) bucket.objects.delete(path);
    expect(await errorCode(fetchFileToCome(personal(sam, tools), photo.id))).toBe('not_found');
  });

  it('doesn’t send the files to the bucket again', async () => {
    const { sam, call, bucket, photo, backup, tools } = await backUpAndLoseEverything();
    await call('restore_backup', backup);
    await fetchFileToCome(personal(sam, tools), photo.id);
    bucket.takeUploads();
    await call('run_backup');
    expect(bucket.takeUploads()).toEqual(['2026-12-23.zip']);
  });
});

describe('printed stickers', () => {
  async function stickerIn() {
    const setup = await setUp();
    const { sam, call, clusterId, property } = setup;
    await call('create_sticker', { propertyId: property.id, waterShutoff: 'By the street' });
    const backup = await backupOf(sam);
    const token = String((await recordsIn(clusterId)).stickers?.[0]?.token);
    await call('delete_cluster', { clusterId });
    const tokenNow = async () => String((await recordsIn(clusterId)).stickers?.[0]?.token);
    return { ...setup, backup, token, tokenNow };
  }

  it('keep working', async () => {
    const { call, backup, token, tokenNow } = await stickerIn();
    expect((await call('look_at_backup', backup)).stickersToPrint).toBe(0);
    await call('restore_backup', backup);
    expect(await tokenNow()).toBe(token);
  });

  it('can’t be taken over by someone who has the file or has seen the sticker', async () => {
    const { backup, token, tokenNow } = await stickerIn();
    const call = asPerson(await createUser('Mallory'));
    expect((await call('look_at_backup', backup)).stickersToPrint).toBe(1);
    await call('restore_backup', backup);
    expect(await tokenNow()).not.toBe(token);
  });
});

describe('a file that someone changed', () => {
  const lose = async () => {
    const setup = await setUp();
    await setup.spend();
    await setup.call('create_lease', leaseInput(setup.property.id));
    const backup = await backupOf(setup.sam);
    await setup.call('delete_cluster', { clusterId: setup.clusterId });
    return { ...setup, backup };
  };
  const first = (backup: Backup, table: string): Row => {
    const row = backup.cluster[table]?.[0];
    if (!row) throw new Error(`The backup has no ${table}`);
    return row;
  };

  it.each<[string, (backup: Backup) => void]>([
    ['a column that doesn’t exist', (b) => Object.assign(first(b, 'expenses'), { 'id) --': 1 })],
    ['a date that isn’t one', (b) => Object.assign(first(b, 'leases'), { starts_on: 'soon' })],
    ['an amount that isn’t one', (b) => Object.assign(first(b, 'expenses'), { amount_cents: 'lots' })],
    ['tenants nobody can read', (b) => Object.assign(first(b, 'leases'), { tenants_json: '{"a":' })],
    ['an id that isn’t one', (b) => Object.assign(first(b, 'expenses'), { id: 'mine' })],
    ['a category that doesn’t exist', (b) => Object.assign(first(b, 'expenses'), { category: 'fun' })],
    ['something else instead of a table', (b) => Object.assign(b.cluster, { expenses: 'none' })],
  ])('is turned away when it has %s', async (_what, change) => {
    const { call, backup, clusterId } = await lose();
    change(backup);
    expect(await errorCode(call('restore_backup', backup))).toBe('invalid_input');
    expect((await recordsIn(clusterId)).properties).toEqual([]);
  });

  it('says where the problem is', async () => {
    const { call, backup } = await lose();
    Object.assign(first(backup, 'leases'), { starts_on: 'soon' });
    expect(await errorMessage(call('look_at_backup', backup))).toContain('leases, row 1, starts_on');
  });

  it('never opens a post’s link as a script', async () => {
    const { sam, call, clusterId, property } = await setUp();
    const listing = await call('create_listing', { propertyId: property.id });
    await call('record_listing_post', { listingId: listing.id, site: 'Zillow', postedOn: '2026-12-23' });
    const backup = await backupOf(sam);
    await call('delete_cluster', { clusterId });
    Object.assign(first(backup, 'listing_posts'), { url: 'javascript:alert(1)' });
    expect(await errorCode(call('restore_backup', backup))).toBe('invalid_input');
  });

  it('can’t reach into someone else’s records', async () => {
    // #given
    const victim = await setUp('Victim');
    const vendor = await victim.call('create_vendor', {
      clusterId: victim.clusterId,
      name: 'Secret Plumbing',
    });
    const { call, clusterId, property, sam } = await setUp();
    await call('create_repair', { propertyId: property.id, title: 'Leak' });
    const backup = await backupOf(sam);
    await call('delete_cluster', { clusterId });
    Object.assign(first(backup, 'repairs'), { vendor_id: vendor.id });
    // #when
    await call('restore_backup', backup);
    // #then
    expect((await recordsIn(clusterId)).repairs).toMatchObject([{ vendor_id: null }]);
  });

  it('can’t change a record that is someone else’s now', async () => {
    // #given
    const victim = await setUp('Victim');
    const { id: expenseId } = await victim.spend();
    const { call, backup, clusterId } = await lose();
    Object.assign(first(backup, 'expenses'), { id: expenseId });
    // #when
    await call('restore_backup', backup);
    // #then
    expect((await recordsIn(clusterId)).expenses).toEqual([]);
    expect((await recordsIn(victim.clusterId)).expenses).toMatchObject([
      { id: expenseId, amount_cents: 4510 },
    ]);
  });

  it('can’t join someone else’s payment', async () => {
    const victim = await setUp('Victim');
    await victim.call('create_payment', {
      clusterId: victim.clusterId,
      propertyId: victim.property.id,
      spentOn: '2026-06-01',
      amount: '10.00',
      parts: [
        { category: 'mortgage_interest', amount: '6.00' },
        { category: 'principal', amount: '4.00' },
      ],
    });
    const [part] = (await recordsIn(victim.clusterId)).expenses ?? [];
    const { call, backup } = await lose();
    Object.assign(first(backup, 'expenses'), { payment_id: part?.payment_id ?? null });
    expect(await errorCode(call('restore_backup', backup))).toBe('invalid_input');
  });

  it('can’t say that someone else did something', async () => {
    const victim = await createUser('Victim');
    const { call, backup, clusterId } = await lose();
    Object.assign(first(backup, 'expenses'), { created_by: victim.id });
    await call('restore_backup', backup);
    expect((await recordsIn(clusterId)).expenses).toMatchObject([{ created_by: null }]);
  });
});

describe('who may put a cluster back', () => {
  it('is only an admin while it is still there', async () => {
    // #given
    const { sam, call, clusterId, property } = await setUp();
    const ana = await createUser('Ana');
    await addMember(clusterId, ana, 'viewer');
    const backup = await backupOf(ana, clusterId);
    await call('delete_property', { propertyId: property.id });
    // #then
    expect((await asPerson(ana)('look_at_backup', backup)).state).toBe('not_yours');
    expect(await errorCode(asPerson(ana)('restore_backup', backup))).toBe('forbidden');
    expect((await asPerson(sam)('look_at_backup', backup)).state).toBe('here');
  });

  it('becomes its only member, and its rentals count for them', async () => {
    // #given
    const { sam, call, clusterId } = await setUp();
    await addMember(clusterId, await createUser('Ana'), 'manager');
    const backup = await backupOf(sam);
    await call('delete_cluster', { clusterId });
    const again = await createUser('Again');
    // #when
    await asPerson(again)('restore_backup', backup);
    // #then
    const { members } = await asPerson(again)('list_members', { clusterId });
    expect(members).toMatchObject([{ email: again.email, role: 'admin' }]);
    expect((await asPerson(again)('get_account')).propertiesUsed).toBe(1);
  });

  it('doesn’t keep the empty cluster everyone starts with', async () => {
    const { sam, call, clusterId } = await setUp();
    const backup = await backupOf(sam);
    await call('delete_cluster', { clusterId });
    const again = await createUser('Again');
    await asPerson(again)('restore_backup', backup);
    const { clusters } = await asPerson(again)('get_account');
    expect(clusters.map(({ id }: { id: string }) => id)).toEqual([clusterId]);
  });

  it('keeps a first cluster that has something in it', async () => {
    const { sam, call, clusterId } = await setUp();
    const backup = await backupOf(sam);
    await call('delete_cluster', { clusterId });
    const again = await setUp('Again');
    await again.call('restore_backup', backup);
    expect((await again.call('get_account')).clusters).toHaveLength(2);
  });
});

describe('messages to tenants after a restore', () => {
  it.each(['delete_cluster', 'delete_property'])(
    'wait for the owner, because the rent since the backup isn’t written down (%s)',
    async (loss) => {
      // #given
      const { sam, call, clusterId, property } = await setUp();
      await call('create_lease', leaseInput(property.id));
      await call('set_house_rules', { clusterId, reminderDays: 5, repairs: null, notes: null });
      const backup = await backupOf(sam);
      await call(loss, loss === 'delete_cluster' ? { clusterId } : { propertyId: property.id });
      // #when
      const look = await call('look_at_backup', backup);
      await call('restore_backup', backup);
      // #then
      expect(look.stopsReminders).toBe(true);
      expect((await recordsIn(clusterId)).house_rules).toMatchObject([{ reminder_days: null }]);
    },
  );
});
