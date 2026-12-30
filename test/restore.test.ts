import { env } from 'cloudflare:workers';
import { strFromU8, unzipSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';
import type { DemoBase } from '../src/server/demo/account.ts';
import { refreshSample } from '../src/server/demo/sample.ts';
import { CLUSTER_TABLES, exportEverything } from '../src/server/export.ts';
import { sweepDeletedFiles } from '../src/server/files.ts';
import { fetchFileToCome, receiveFileToCome } from '../src/server/restore/files.ts';
import { IS_LEFT_OUT, TABLES, type TableName } from '../src/server/restore/tables.ts';
import type { HomeProperty } from '../src/shared/home.ts';
import { FakeBucket } from './fake-bucket.ts';
import { HTML, JPEG, PDF, pictureOf } from './samples.ts';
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

/** What Claude made of a receipt isn't in a backup. A receipt that still waits is read again. */
const withoutWhatStays = ({ read_json: _, token_hash: __, ...row }: Row): Row =>
  row.paper_json && row.status === 'out'
    ? { ...row, status: 'taken_back' }
    : { ...row, ...('is_open' in row && { is_open: 0 }) };

const inOrder = (rows: Row[] = []) => rows.map((row) => JSON.stringify(row)).sort();

describe('what a restore knows about', () => {
  const names = Object.keys(TABLES) as TableName[];

  it('covers every table in an export, or leaves it out on purpose', () => {
    expect([...names, ...IS_LEFT_OUT].sort()).toEqual([...CLUSTER_TABLES].sort());
  });

  it.each(names)('knows every column of %s', async (table) => {
    const { results } = await env.DB.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>();
    const notStored =
      { stickers: ['seal'], yard_signs: ['seal'], files: ['path', 'folder'] }[table as string] ?? [];
    const known = Object.keys(TABLES[table].columns.shape).filter((column) => !notStored.includes(column));
    const notExported = { files: ['read_json'] }[table as string] ?? [];
    expect([...known, ...notExported].sort()).toEqual(results.map(({ name }) => name).sort());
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
    // The bill that a repeating one follows. The database only keeps two from following the same one.
    const unchecked = table === 'bills' ? { previous_id: 'bills' } : {};
    const { partOf = {}, pointsTo = {} } = TABLES[table];
    expect({ partOf, pointsTo }).toEqual({
      partOf: pointing('CASCADE'),
      pointsTo: { ...pointing('SET NULL'), ...unchecked },
    });
  });

  it.each(names)('knows about every column of %s that holds an id', (table) => {
    const { columns, partOf = {}, pointsTo = {}, people = [] } = TABLES[table];
    const known = ['cluster_id', ...Object.keys(partOf), ...Object.keys(pointsTo), ...people];
    const others = Object.keys(columns.shape).filter(
      (column) => /_id$/.test(column) && !known.includes(column),
    );
    const settledElsewhere = ['payment_id', 'target_id'];
    expect(others.filter((column) => !settledElsewhere.includes(column))).toEqual([]);
  });

  it.each(names)('takes a fraction wherever %s may have one', async (table) => {
    const { results } = await env.DB.prepare(`PRAGMA table_info(${table})`).all<{
      name: string;
      type: string;
    }>();
    const fractions = results.filter(({ type }) => type === 'REAL').map(({ name }) => name);
    const refused = fractions.filter(
      (column) => !TABLES[table].columns.shape[column]?.safeParse(2.5).success,
    );
    expect(refused).toEqual([]);
  });

  it.each(names)('puts back whatever %s hangs on first', (table) => {
    const { partOf = {}, pointsTo = {} } = TABLES[table];
    // Files come back one by one after everything else, and are linked again as they arrive.
    const others = [...Object.values(partOf), ...Object.values(pointsTo)].filter(
      (other) => other !== table && other !== 'files',
    );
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
    const demo: DemoBase = { ...base, readPicture: pictureOf };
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
    const { homes }: { homes: HomeProperty[] } = await call('get_home', {
      today: new Date().toISOString().slice(0, 10),
    });
    const offer = homes.flatMap(({ needs }) => needs).find(({ kind }) => kind === 'offer');
    await call('answer_offer', { clusterId: owner.clusterId, offerId: offer?.id, isYes: true });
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
    expect(inOrder(after[table]?.map(withoutWhatStays))).toEqual(
      inOrder(before[table]?.map(withoutWhatStays)),
    );
  });

  it('stops papers that were still out, so that nobody signs through a file that was edited', () => {
    expect([before.signings, after.signings].map((all) => all?.map(({ status }) => status))).toEqual([
      ['out'],
      ['taken_back'],
    ]);
  });

  it('leaves the links to sign behind, because a backup is a file that anyone can edit', () => {
    expect(after.signers?.map(({ token_hash }) => token_hash)).toEqual(before.signers?.map(() => null));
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

  it('keeps what the owner said since, when they answered the same offer again', async () => {
    // #given
    const { sam, call, clusterId, property } = await setUp();
    const answer = (propertyId: string, isOn: number) =>
      env.DB.prepare(
        `INSERT INTO habits (id, cluster_id, about, is_on, store, category, property_id, created_at, updated_at)
         VALUES (?1, ?2, 'store pecan hardware', ?3, 'Pecan Hardware', 'repairs', ?4, ?5, ?5)`,
      )
        .bind(crypto.randomUUID(), clusterId, isOn, propertyId, '2026-12-01T18:00:00.000Z')
        .run();
    await answer(property.id, 1);
    const backup = await backupOf(sam);
    await call('delete_property', { propertyId: property.id });
    const { id: elsewhere } = await call('create_property', propertyInput(clusterId, { street: '9 Elm St' }));
    await answer(elsewhere, 0);
    // #when
    await call('restore_backup', backup);
    // #then
    expect((await recordsIn(clusterId)).habits).toMatchObject([{ property_id: elsewhere, is_on: 0 }]);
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

describe('a backup from before a column was added', () => {
  it('still goes back, with what the column starts out with', async () => {
    // #given
    const { sam, call, clusterId, property } = await setUp();
    await call('create_sticker', { propertyId: property.id });
    await call('create_bill', {
      propertyId: property.id,
      title: 'HOA',
      category: 'other',
      dueOn: '2027-01-17',
    });
    const { accountId, cluster } = await backupOf(sam);
    const older = JSON.parse(
      JSON.stringify(cluster, (key, value) =>
        /^(seal|in_service_on|due_day)$/.test(key) ? undefined : value,
      ),
    );
    await call('delete_cluster', { clusterId });
    // #when
    await call('restore_backup', { accountId, cluster: older });
    // #then
    const { properties, stickers, bills } = await recordsIn(clusterId);
    expect({ properties, stickers, bills }).toMatchObject({
      properties: [{ id: property.id, in_service_on: null }],
      stickers: [{ property_id: property.id }],
      bills: [{ due_day: 17 }],
    });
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
    expect(await call('list_files_to_come')).toEqual({
      files: [{ id: photo.id, path: expect.stringContaining('front.jpg'), isInBucket: false }],
      hasBucket: false,
    });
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

  it('go back into the house book, whether they arrive now or after another backup', async () => {
    // #given
    const { sam, call, clusterId, property, upload } = await setUp();
    const photo = await upload('label.jpg');
    await call('create_equipment', { propertyId: property.id, kind: 'refrigerator', photoId: photo.id });
    const photoIds = async () => (await recordsIn(clusterId)).equipment?.map(({ photo_id }) => photo_id);
    const loseAndRestore = async () => {
      const backup = await backupOf(sam);
      await call('delete_cluster', { clusterId });
      await call('restore_backup', backup);
    };
    await loseAndRestore();
    const before = await photoIds();
    // #when
    await loseAndRestore();
    await receiveFileToCome(personal(sam), photo.id, JPEG);
    // #then
    expect([before, await photoIds()]).toEqual([[null], [photo.id]]);
  });

  it('go back to the sticker that shows them, whether they arrive now or after another backup', async () => {
    // #given
    const { sam, call, clusterId, property, upload } = await setUp();
    const photo = await upload('valve.jpg');
    await call('create_sticker', { propertyId: property.id, waterPhotoId: photo.id });
    const photoIds = async () => (await recordsIn(clusterId)).stickers?.map((one) => one.water_photo_id);
    const loseAndRestore = async () => {
      const backup = await backupOf(sam);
      await call('delete_cluster', { clusterId });
      await call('restore_backup', backup);
    };
    await loseAndRestore();
    const before = await photoIds();
    // #when
    await loseAndRestore();
    await receiveFileToCome(personal(sam), photo.id, JPEG);
    // #then
    expect([before, await photoIds()]).toEqual([[null], [photo.id]]);
  });

  it('go back to the owner’s own papers', async () => {
    // #given
    const { sam, call, clusterId, upload } = await setUp();
    const pdf = await upload('lease.jpg');
    const now = new Date().toISOString();
    await env.DB.prepare(
      "INSERT INTO own_papers (id, cluster_id, name, file_id, boxes_json, created_at, updated_at) VALUES (?, ?, 'Lease', ?, '[]', ?, ?)",
    )
      .bind(crypto.randomUUID(), clusterId, pdf.id, now, now)
      .run();
    const fileId = async () => (await recordsIn(clusterId)).own_papers?.[0]?.file_id;
    const loseAndRestore = async () => {
      const backup = await backupOf(sam);
      await call('delete_cluster', { clusterId });
      await call('restore_backup', backup);
    };
    await loseAndRestore();
    // The second time, the PDF is still to come from the first backup.
    await loseAndRestore();
    const before = await fileId();
    // #when
    await receiveFileToCome(personal(sam), pdf.id, JPEG);
    // #then
    expect([before, await fileId()]).toEqual([null, pdf.id]);
  });

  it('leave out the PDF of a paper that was still out, which nobody signed', async () => {
    // #given
    const { sam, call, clusterId, property, upload } = await setUp();
    const pdf = await upload('sent.jpg');
    await env.DB.prepare(
      `INSERT INTO signings (id, cluster_id, property_id, paper, title, paper_json, marks_json, status, created_at,
                             expires_at, sent_file_id)
       VALUES (?1, ?2, ?3, 'own', 'Lease', '{"title":"Lease","blocks":[]}', '[]', 'out', ?4, ?4, ?5)`,
    )
      .bind(crypto.randomUUID(), clusterId, property.id, new Date().toISOString(), pdf.id)
      .run();
    const backup = await backupOf(sam);
    await call('delete_cluster', { clusterId });
    // #when
    await call('restore_backup', backup);
    // #then
    const coming = await env.DB.prepare('SELECT 1 FROM files_to_come WHERE id = ?').bind(pdf.id).first();
    expect([coming, (await recordsIn(clusterId)).signings?.[0]?.status]).toEqual([null, 'taken_back']);
  });

  it('go back to the paper that everyone signed', async () => {
    // #given
    const { sam, call, clusterId, property, upload } = await setUp();
    const pdf = await upload('signed.jpg');
    await env.DB.prepare(
      `INSERT INTO signings (id, cluster_id, property_id, paper, title, paper_json, status, created_at, expires_at, file_id)
       VALUES (?1, ?2, ?3, 'pets', 'Pet agreement', '{"title":"Pet agreement","blocks":[]}', 'done', ?4, ?4, ?5)`,
    )
      .bind(crypto.randomUUID(), clusterId, property.id, new Date().toISOString(), pdf.id)
      .run();
    const fileIds = async () => (await recordsIn(clusterId)).signings?.map(({ file_id }) => file_id);
    const backup = await backupOf(sam);
    await call('delete_cluster', { clusterId });
    await call('restore_backup', backup);
    const before = await fileIds();
    // #when
    await receiveFileToCome(personal(sam), pdf.id, JPEG);
    // #then
    expect([before, await fileIds()]).toEqual([[null], [pdf.id]]);
  });

  describe('when a file of theirs still waits under Deleted', () => {
    /** The photo was at a house that is gone, and then at another one, where somebody deleted it. */
    async function deletedElsewhere() {
      const setup = await setUp();
      const { sam, call, clusterId, property, upload } = setup;
      const photo = await upload('front.jpg');
      const backup = await backupOf(sam);
      const other = await call('create_property', propertyInput(clusterId, { street: '200 Other St' }));
      await call('update_file', { fileId: photo.id, propertyId: other.id });
      await call('delete_file', { fileId: photo.id });
      await call('delete_property', { propertyId: property.id });
      await call('restore_backup', backup);
      const coming = async () => (await call('list_files_to_come')).files.length;
      const deleted = async () => (await call('list_deleted_files', { clusterId })).length;
      return { ...setup, photo, coming, deleted, ctx: personal(sam) };
    }

    it('are there once, whichever way they come back first', async () => {
      // #given
      const first = await deletedElsewhere();
      const second = await deletedElsewhere();

      // #when
      await receiveFileToCome(first.ctx, first.photo.id, JPEG);
      await second.call('put_back_files', { clusterId: second.clusterId, fileIds: [second.photo.id] });

      // #then
      const left = [first, second].map(async ({ coming, deleted }) => [await coming(), await deleted()]);
      expect(await Promise.all(left)).toEqual([
        [0, 0],
        [0, 0],
      ]);
    });

    it('are linked the way the backup says when somebody puts them back by hand', async () => {
      // #given
      const { sam, call, clusterId, property, upload } = await setUp();
      const label = await upload('label.jpg');
      await call('create_equipment', { propertyId: property.id, kind: 'refrigerator', photoId: label.id });
      const backup = await backupOf(sam);
      const other = await call('create_property', propertyInput(clusterId, { street: '200 Other St' }));
      await call('update_file', { fileId: label.id, propertyId: other.id });
      await call('delete_property', { propertyId: property.id });
      await call('delete_file', { fileId: label.id });
      await call('restore_backup', backup);
      const photoIds = async () => (await recordsIn(clusterId)).equipment?.map(({ photo_id }) => photo_id);
      const before = await photoIds();

      // #when
      await call('put_back_files', { clusterId, fileIds: [label.id] });

      // #then
      expect([before, await photoIds()]).toEqual([[null], [label.id]]);
    });

    it('don’t take its bytes along when there is no room for them', async () => {
      // #given
      const { sam, photo, clusterId, call } = await deletedElsewhere();
      const settings = { ...personal(sam).settings, storageLimitBytes: 1 };

      // #when
      const code = await errorCode(receiveFileToCome(personal(sam, { settings }), photo.id, JPEG));

      // #then
      await call('put_back_files', { clusterId, fileIds: [photo.id] });
      expect([code, await env.FILES.head(photo.id)]).toEqual(['limit_reached', expect.anything()]);
    });

    it('leave the one of somebody else alone', async () => {
      // #given
      const { sam, call, clusterId, upload } = await setUp();
      const photo = await upload('front.jpg');
      const backup = await backupOf(sam);
      await call('delete_file', { fileId: photo.id });
      const partner = await createUser('Partner');
      await asPerson(partner)('restore_backup', backup);

      // #when
      const { files } = await asPerson(partner)('list_files_to_come');
      await receiveFileToCome(personal(partner), files[0].id, JPEG);

      // #then
      expect([files[0].id === photo.id, await call('list_deleted_files', { clusterId })]).toMatchObject([
        false,
        [{ id: photo.id }],
      ]);
    });
  });

  it('survive a sweep that hadn’t got to them yet', async () => {
    // #given
    const { photo, ctx } = await loseEverything(async (fileId) => {
      await env.DB.prepare('INSERT INTO deleted_files (id) VALUES (?)').bind(fileId).run();
    });
    // #when
    await receiveFileToCome(ctx, photo.id, JPEG);
    await sweepDeletedFiles(env.DB, env.FILES, NOW);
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

  it.each([
    ['a page', HTML],
    ['a paper in place of a photo', PDF],
    ['another photo', new Uint8Array([...JPEG, 1])],
  ])('can’t be swapped for %s', async (_what, bytes) => {
    const { photo, ctx } = await loseEverything();
    expect(await errorCode(receiveFileToCome(ctx, photo.id, bytes))).toBe('invalid_input');
  });

  it('are in the next backup, too, while they are still to come', async () => {
    // #given
    const { sam, call, clusterId, photo, property } = await loseEverything();
    const next = await backupOf(sam);
    await call('delete_cluster', { clusterId });
    // #when
    await call('restore_backup', next);
    await receiveFileToCome(personal(sam), photo.id, JPEG);
    // #then
    const { files, listing_photos: shown } = await recordsIn(clusterId);
    expect(files).toMatchObject([{ id: photo.id, property_id: property.id }]);
    expect(shown).toMatchObject([{ file_id: photo.id }]);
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
    expect(await call('list_files_to_come')).toMatchObject({
      files: [{ isInBucket: true }],
      hasBucket: true,
    });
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

  it.each<[string, string, number, string, string]>([
    ['the file is gone', 'front.jpg', 404, 'NoSuchKey', 'not_found'],
    ['the file is gone, and the key may not know', 'front.jpg', 403, 'AccessDenied', 'not_found'],
    ['the key can’t read', '', 403, 'AccessDenied', 'unavailable'],
  ])('says so when %s', async (_what, only, status, code, expected) => {
    const { sam, call, bucket, photo, backup, tools } = await backUpAndLoseEverything();
    await call('restore_backup', backup);
    bucket.refuseReading(status, code, only);
    expect(await errorCode(fetchFileToCome(personal(sam, tools), photo.id))).toBe(expected);
  });

  it('doesn’t look in the bucket for a file that was only in a download', async () => {
    // #given
    const { sam, call, clusterId, upload } = await setUp();
    await upload('front.jpg');
    const download = await backupOf(sam);
    await call('delete_cluster', { clusterId });
    await call('restore_backup', download);
    const bucket = new FakeBucket();
    const withBucket = asPerson(sam, { tools: { sendToBucket: bucket.send } });
    await withBucket('connect_backup', BUCKET);
    await withBucket('run_backup');
    const weekly = readBackup(bucket.readRecord('Records/2026-12-23.zip', 'everything.json'), clusterId);
    await call('delete_cluster', { clusterId });
    // #when
    await call('restore_backup', weekly);
    // #then
    expect((await call('list_files_to_come')).files).toMatchObject([{ isInBucket: false }]);
  });

  it('remembers where a file is that hadn’t come yet when the next one was made', async () => {
    // #given
    const { sam, call, bucket, photo, backup, clusterId, tools } = await backUpAndLoseEverything();
    await call('restore_backup', backup);
    await call('disconnect_backup');
    await call('connect_backup', BUCKET);
    await call('run_backup');
    const newest = [...bucket.objects].filter(([path]) => path.endsWith('.zip')).at(-1)?.[1];
    const next = readBackup(strFromU8(unzipSync(newest ?? JPEG)['everything.json'] ?? JPEG), clusterId);
    await call('delete_cluster', { clusterId });
    // #when
    await call('restore_backup', next);
    await fetchFileToCome(personal(sam, tools), photo.id);
    // #then
    expect((await recordsIn(clusterId)).files).toMatchObject([{ id: photo.id }]);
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
    const lease = await setup.call('create_lease', leaseInput(setup.property.id));
    await setup.call('draft_message', { leaseId: lease.id, subject: 'Hi', body: 'Hello' });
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
    [
      'a second header in an email',
      (b) => Object.assign(first(b, 'messages'), { subject: 'Hi\r\nBcc: all' }),
    ],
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

  it('gets a copy of a record whose id is someone else’s, and leaves theirs alone', async () => {
    // #given
    const victim = await setUp('Victim');
    const { id: expenseId } = await victim.spend();
    const { call, backup, clusterId } = await lose();
    Object.assign(first(backup, 'expenses'), { id: expenseId });
    // #when
    await call('restore_backup', backup);
    // #then
    const [mine] = (await recordsIn(clusterId)).expenses ?? [];
    expect(mine?.id).not.toBe(expenseId);
    expect((await recordsIn(victim.clusterId)).expenses).toMatchObject([
      { id: expenseId, amount_cents: 4510 },
    ]);
  });

  it('can’t join someone else’s payment', async () => {
    // #given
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
    const { call, backup, clusterId } = await lose();
    Object.assign(first(backup, 'expenses'), { payment_id: part?.payment_id ?? null });
    // #when
    await call('restore_backup', backup);
    // #then
    const [mine] = (await recordsIn(clusterId)).expenses ?? [];
    expect(mine?.payment_id).not.toBe(part?.payment_id);
  });

  it('can’t take the place of someone else’s next bill', async () => {
    // #given
    const victim = await setUp('Victim');
    const bill = { title: 'HOA', category: 'other', dueOn: '2027-01-17', amount: '10.00' };
    const theirs = await victim.call('create_bill', { ...bill, propertyId: victim.property.id });
    const { sam, call, clusterId, property } = await setUp();
    await call('create_bill', { ...bill, propertyId: property.id });
    const backup = await backupOf(sam);
    await call('delete_cluster', { clusterId });
    Object.assign(first(backup, 'bills'), { previous_id: theirs.id });
    // #when
    await call('restore_backup', backup);
    // #then
    expect((await recordsIn(clusterId)).bills).toMatchObject([{ previous_id: null }]);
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

  describe('after a former partner restored the same rentals first', () => {
    async function getThereSecond(loss: 'delete_cluster' | 'delete_property') {
      const setup = await setUp();
      const { sam, call, clusterId, property } = setup;
      await call('create_lease', leaseInput(property.id));
      await call('create_sticker', { propertyId: property.id });
      const backup = await backupOf(sam);
      await call(loss, loss === 'delete_cluster' ? { clusterId } : { propertyId: property.id });
      const partner = await createUser('Partner');
      const asPartner = JSON.parse(JSON.stringify(backup));
      if (loss === 'delete_property') asPartner.cluster.id = crypto.randomUUID();
      await asPerson(partner)('restore_backup', asPartner);
      const theirs = await recordsIn(asPartner.cluster.id);
      return { ...setup, backup, theirs, theirCluster: asPartner.cluster.id as string };
    }

    it.each(['delete_cluster', 'delete_property'] as const)(
      'still works, with ids of their own (%s)',
      async (loss) => {
        // #given
        const { sam, call, backup, theirs, theirCluster } = await getThereSecond(loss);
        expect((await call('look_at_backup', backup)).rentals).toMatchObject([{ isHere: false }]);
        // #when
        await call('restore_backup', backup);
        // #then
        const { clusters, propertiesUsed } = await call('get_account');
        const mine = await recordsIn(clusters.at(-1).id);
        expect(propertiesUsed).toBe(1);
        expect(mine.leases).toMatchObject([{ property_id: mine.properties?.[0]?.id }]);
        expect(mine.leases?.[0]?.id).not.toBe(theirs.leases?.[0]?.id);
        expect(await recordsIn(theirCluster)).toEqual(theirs);
        expect(sam.id).toBe(mine.properties?.[0]?.account_id);
      },
    );

    it.each(['delete_cluster', 'delete_property'] as const)(
      'adds nothing the second time (%s)',
      async (loss) => {
        const { call, backup } = await getThereSecond(loss);
        await call('restore_backup', backup);
        expect(await errorCode(call('restore_backup', backup))).toBe('conflict');
      },
    );

    it('keeps the photos on a signed walk-through with the photos of this person', async () => {
      // #given
      const { sam, call, clusterId, property } = await setUp();
      const { id: leaseId } = await call('create_lease', leaseInput(property.id));
      const about = { clusterId, kind: 'photo', name: 'Sink.jpg', leaseId, moment: 'in', room: 'Kitchen' };
      await sendFile((await call('create_upload', about)).uploadUrl, JPEG);
      await call('send_walk_through', { leaseId });
      const backup = await backupOf(sam);
      await call('delete_cluster', { clusterId });
      await asPerson(await createUser('Partner'))('restore_backup', backup);
      // #when
      await call('restore_backup', backup);
      // #then
      const { clusters } = await call('get_account');
      const { signings } = await recordsIn(clusters.at(-1).id);
      const mine = await env.DB.prepare('SELECT id FROM files_to_come WHERE account_id = ?')
        .bind(sam.id)
        .first<string>('id');
      const { blocks } = JSON.parse(String(signings?.[0]?.paper_json));
      const onPaper = blocks.find(({ kind }: { kind: string }) => kind === 'photos').photos[0].id;
      expect(onPaper).toBe(mine);
    });

    it('doesn’t double what two rentals share once the partner deleted theirs', async () => {
      // #given
      const { sam, call, clusterId, property } = await setUp();
      const other = await call('create_property', propertyInput(clusterId, { street: '200 Other St' }));
      const llc = await call('create_owner', { clusterId, name: 'Creek LLC', kind: 'llc' });
      for (const propertyId of [property.id, other.id]) {
        await call('set_property_owners', { propertyId, owners: [{ ownerId: llc.id, percent: 100 }] });
      }
      const payment = { clusterId, spentOn: '2026-06-01', amount: '10.00' };
      await call('create_payment', {
        ...payment,
        propertyId: property.id,
        parts: [
          { category: 'mortgage_interest', amount: '6.00' },
          { category: 'principal', amount: '4.00' },
        ],
      });
      const backup = await backupOf(sam);
      const [, part] = backup.cluster.expenses ?? [];
      Object.assign(part ?? {}, { property_id: other.id });
      await call('delete_cluster', { clusterId });
      const partner = asPerson(await createUser('Partner'));
      await partner('restore_backup', backup);
      await call('restore_backup', backup);
      await partner('delete_cluster', { clusterId });
      const mine = (await call('get_account')).clusters.at(-1).id;
      const second = (await call('list_properties', { clusterId: mine })).find(
        ({ street }: { street: string }) => street === '200 Other St',
      );
      await call('delete_property', { propertyId: second.id });
      // #when
      await call('restore_backup', backup);
      // #then
      const { owners, expenses } = await recordsIn(mine);
      expect(owners).toHaveLength(1);
      expect(new Set(expenses?.map(({ payment_id }) => payment_id)).size).toBe(1);
    });

    it('goes on for someone who was asked back to the first one', async () => {
      // #given
      const { clusterId } = await setUp();
      const ana = await createUser('Ana');
      await addMember(clusterId, ana, 'viewer');
      const backup = await backupOf(ana, clusterId);
      await env.DB.prepare('DELETE FROM memberships WHERE user_id = ? AND cluster_id = ?')
        .bind(ana.id, clusterId)
        .run();
      const callAsAna = asPerson(ana);
      await callAsAna('restore_backup', backup);
      await addMember(clusterId, ana, 'viewer');
      // #when
      const look = await callAsAna('look_at_backup', backup);
      // #then
      expect(look).toMatchObject({ state: 'here', rentals: [{ isHere: true }] });
    });

    it('adds nothing even after the partner deleted theirs', async () => {
      const { call, backup, theirCluster } = await getThereSecond('delete_property');
      await call('restore_backup', backup);
      await env.DB.prepare('DELETE FROM clusters WHERE id = ?').bind(theirCluster).run();
      expect(await errorCode(call('restore_backup', backup))).toBe('conflict');
    });
  });

  it('is never someone who was a moment too late', async () => {
    // #given
    const { sam, call, clusterId } = await setUp();
    const backup = await backupOf(sam);
    await call('delete_cluster', { clusterId });
    const late = await createUser('Late');
    const empty = { ...backup, cluster: { id: clusterId, name: 'My rentals' } };
    const overtaken = new Proxy(env.DB, {
      get(db, key) {
        if (key !== 'batch') return Reflect.get(db, key).bind(db);
        return async (statements: D1PreparedStatement[]) => {
          await call('restore_backup', backup);
          return db.batch(statements);
        };
      },
    });
    // #when
    const attempt = asPerson(late, { tools: { db: overtaken } })('restore_backup', empty);
    // #then
    expect(await errorCode(attempt)).toBe('conflict');
    expect((await call('list_members', { clusterId })).members).toMatchObject([{ email: sam.email }]);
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
    'wait for the owner, because what happened since the backup isn’t written down (%s)',
    async (loss) => {
      // #given
      const { sam, call, clusterId, property } = await setUp();
      await call('create_lease', leaseInput(property.id));
      const messages = { reminderDays: 5, tellsOfVisits: true, warnsOfFreeze: true };
      await call('set_house_rules', { clusterId, ...messages, repairs: null, notes: null });
      const backup = await backupOf(sam);
      await call(loss, loss === 'delete_cluster' ? { clusterId } : { propertyId: property.id });
      // #when
      const look = await call('look_at_backup', backup);
      await call('restore_backup', backup);
      // #then
      expect(look.stopsMessages).toBe(true);
      expect((await recordsIn(clusterId)).house_rules).toMatchObject([
        { reminder_days: null, tells_of_visits: 0, warns_of_freeze: 0 },
      ]);
    },
  );
});
