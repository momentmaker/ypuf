import { env } from 'cloudflare:workers';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { exportEverything, NOT_EXPORTED, TABLES_IN_EXPORT } from '../src/server/export.ts';
import { JPEG } from './samples.ts';
import {
  addMember,
  asPerson,
  contextFor,
  createUser,
  leaseInput,
  propertyInput,
  sendFile,
  type TestUser,
} from './support.ts';

async function exportFor(user: TestUser): Promise<Record<string, Uint8Array>> {
  const response = await exportEverything(contextFor({ userId: user.id, agentName: null, canWrite: true }));
  return unzipSync(new Uint8Array(await response.arrayBuffer()));
}

function readText(files: Record<string, Uint8Array>, path: string): string {
  const bytes = files[path];
  if (!bytes) throw new Error(`${path} is missing. The export has: ${Object.keys(files).join(', ')}`);
  return strFromU8(bytes);
}

async function setUp() {
  const sam = await createUser();
  const call = asPerson(sam);
  const { clusterId } = sam;
  const property = await call('create_property', propertyInput(clusterId));
  const llc = await call('create_owner', { clusterId, name: 'Creek LLC', kind: 'llc' });
  await call('set_property_owners', { propertyId: property.id, owners: [{ ownerId: llc.id, percent: 100 }] });
  const spend = (overrides: Record<string, unknown> = {}) =>
    call('create_expense', {
      clusterId,
      propertyId: property.id,
      spentOn: '2026-06-15',
      amount: '45.10',
      category: 'repairs',
      vendor: 'Home Depot',
      ...overrides,
    });
  return { sam, call, clusterId, property, spend };
}

describe('export', () => {
  it('accounts for every table in the database', async () => {
    const { results } = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name <> 'd1_migrations'",
    ).all<{ name: string }>();
    const known = [...TABLES_IN_EXPORT, ...NOT_EXPORTED].sort();
    expect(results.map((row) => row.name).sort()).toEqual(known);
  });

  it('includes receipts with names a person can read', async () => {
    const { call, clusterId, spend } = await setUp();
    const expense = await spend();
    const { uploadUrl } = await call('create_upload', {
      clusterId,
      kind: 'receipt',
      name: 'IMG_1.jpg',
      expenseId: expense.id,
    });
    await sendFile(uploadUrl, JPEG);
    const user = (await call('get_account')).user;
    const files = await exportFor(user);
    const path = 'My rentals/100 Test Creek Dr, Round Rock/Receipts/2026-06-15 Home Depot 45.10 IMG_1.jpg';
    expect(files[path]).toEqual(new Uint8Array(JPEG));
    expect(readText(files, 'My rentals/Expenses.csv')).toContain('IMG_1.jpg');
  });

  it('keeps both files when two have the same name', async () => {
    const { sam, call, clusterId, property } = await setUp();
    for (let i = 0; i < 2; i++) {
      const { uploadUrl } = await call('create_upload', {
        clusterId,
        kind: 'photo',
        name: 'Kitchen.jpg',
        propertyId: property.id,
      });
      await sendFile(uploadUrl, JPEG);
    }
    const photos = Object.keys(await exportFor(sam)).filter((path) => path.includes('/Photos/'));
    expect(photos).toEqual([
      'My rentals/100 Test Creek Dr, Round Rock/Photos/Kitchen.jpg',
      'My rentals/100 Test Creek Dr, Round Rock/Photos/Kitchen (2).jpg',
    ]);
  });

  it('writes spreadsheets that match the ledger', async () => {
    const { sam, spend } = await setUp();
    await spend();
    await spend({ amount: '-5.10', vendor: null });
    await spend({ amount: '900.00', category: 'improvement', spentOn: '2025-02-01' });
    const files = await exportFor(sam);
    const expenses = readText(files, 'My rentals/Expenses.csv').trimEnd().split('\r\n');
    expect(expenses[0]).toBe(
      'Date,Property,Vendor,Amount,Your name for it,Category,Schedule E line (2026 form),Description,Part of a payment of,Files',
    );
    expect(expenses).toContain('2026-06-15,"100 Test Creek Dr, Round Rock",,-5.10,,Repairs,14,,,');
    const summary = readText(files, 'My rentals/Schedule E summary.csv').trimEnd().split('\r\n').slice(1);
    expect(summary).toEqual([
      '2025,"100 Test Creek Dr, Round Rock",,Improvement (depreciated),900.00',
      '2026,"100 Test Creek Dr, Round Rock",14,Repairs,40.00',
    ]);
  });

  it('writes the owner’s own names, and which parts were one payment', async () => {
    // #given
    const { sam, call, clusterId, property } = await setUp();
    const { expenseIds } = await call('create_payment', {
      clusterId,
      propertyId: property.id,
      spentOn: '2026-06-01',
      vendor: 'First Bank',
      amount: '1342.10',
      parts: [
        { name: 'House loan', category: 'mortgage_interest', amount: '912.40' },
        { category: 'principal', amount: '429.70' },
      ],
    });
    const link = await call('create_upload', {
      clusterId,
      kind: 'receipt',
      name: 'statement.jpg',
      expenseId: expenseIds[1],
    });
    await sendFile(link.uploadUrl, JPEG);

    // #when
    const rows = readText(await exportFor(sam), 'My rentals/Expenses.csv')
      .trimEnd()
      .split('\r\n')
      .slice(1);

    // #then
    const receipt =
      '"My rentals/100 Test Creek Dr, Round Rock/Receipts/2026-06-01 First Bank 1342.10 statement.jpg"';
    expect(rows).toEqual([
      `2026-06-01,"100 Test Creek Dr, Round Rock",First Bank,912.40,House loan,"Mortgage interest paid to banks, etc.",12,,1342.10,${receipt}`,
      `2026-06-01,"100 Test Creek Dr, Round Rock",First Bank,429.70,,Loan principal or escrow,,,1342.10,${receipt}`,
    ]);
  });

  it('lists bills with the day each was paid', async () => {
    const { sam, call, property } = await setUp();
    const bill = { propertyId: property.id, category: 'taxes', amount: '6214.80' };
    const paid = await call('create_bill', { ...bill, title: 'County tax', dueOn: '2027-01-31' });
    await call('create_bill', { ...bill, title: 'City tax', dueOn: '2027-02-15', amount: null });
    await call('pay_bill', { billId: paid.id, paidOn: '2026-12-23' });
    const bills = readText(await exportFor(sam), 'My rentals/Bills.csv')
      .trimEnd()
      .split('\r\n')
      .slice(1);
    expect(bills).toEqual([
      '2027-01-31,"100 Test Creek Dr, Round Rock",County tax,6214.80,Taxes,2026-12-23,,,',
      '2027-02-15,"100 Test Creek Dr, Round Rock",City tax,,Taxes,,,,',
    ]);
  });

  it('lists what was written to rent a place out, its photos, and where it was up', async () => {
    // #given
    const { sam, call, clusterId, property } = await setUp();
    const { uploadUrl } = await call('create_upload', {
      clusterId,
      kind: 'photo',
      name: 'front.jpg',
      propertyId: property.id,
    });
    const photo = await sendFile(uploadUrl, JPEG);
    const listing = await call('create_listing', {
      propertyId: property.id,
      headline: 'By the creek',
      rent: '1850.00',
      photoIds: [photo.id],
    });
    await call('record_listing_post', { listingId: listing.id, site: 'Zillow', postedOn: '2026-12-23' });
    // #when
    const [, row = ''] = readText(await exportFor(sam), 'My rentals/Listings.csv').split('\r\n');
    // #then
    expect(row).toMatch(/^"100 Test Creek Dr, Round Rock",,posted,By the creek,,1850\.00,/);
    expect(row).toContain('front.jpg');
    expect(row).toMatch(/"Zillow, posted 2026-12-23"$/);
  });

  it('lists leases and what the tenants paid', async () => {
    // #given
    const { sam, call, property } = await setUp();
    const lease = await call('create_lease', leaseInput(property.id));
    const payment = { leaseId: lease.id, paidOn: '2026-12-02', amount: '1850.00', note: 'Zelle' };
    await call('record_payment', payment);
    // #when
    const files = await exportFor(sam);
    // #then
    const place = '"100 Test Creek Dr, Round Rock"';
    const rows = (name: string) => readText(files, `My rentals/${name}`).trimEnd().split('\r\n').slice(1);
    expect(rows('Leases.csv')).toEqual([
      `${place},,Dana Ruiz,dana@example.com,,2026-10-01,2027-09-30,1850.00,1,1850.00,,,,`,
    ]);
    expect(rows('Rent.csv')).toEqual([`2026-12-02,${place},Dana Ruiz,Payment,1850.00,Zelle`]);
  });

  it('names a photo of a room after the room', async () => {
    // #given
    const { sam, call, clusterId, property } = await setUp();
    const { id: leaseId } = await call('create_lease', leaseInput(property.id));
    const room = { leaseId, moment: 'in', room: 'Kitchen' };
    const { uploadUrl } = await call('create_upload', {
      clusterId,
      kind: 'photo',
      name: 'IMG_2.jpg',
      ...room,
    });
    // #when
    await sendFile(uploadUrl, JPEG);
    // #then
    const path = 'My rentals/100 Test Creek Dr, Round Rock/Photos/Move-in Kitchen IMG_2.jpg';
    expect(Object.keys(await exportFor(sam))).toContain(path);
  });

  it('marks spreadsheets as UTF-8 so Excel shows accented letters', async () => {
    const { sam } = await setUp();
    const sheet = (await exportFor(sam))['My rentals/Expenses.csv'];
    expect([...(sheet?.slice(0, 3) ?? [])]).toEqual([0xef, 0xbb, 0xbf]);
  });

  it('keeps spreadsheet programs from running text as a formula', async () => {
    const { sam, spend } = await setUp();
    await spend({ vendor: '=HYPERLINK("http://evil.example","Refund")' });
    const csv = readText(await exportFor(sam), 'My rentals/Expenses.csv');
    expect(csv).toContain(`"'=HYPERLINK(""http://evil.example"",""Refund"")"`);
  });

  it('holds the complete data in one file', async () => {
    const { sam, spend } = await setUp();
    await spend();
    const data = JSON.parse(readText(await exportFor(sam), 'everything.json'));
    expect(data).toMatchObject({ format: 'ypuf-export', version: 1, account: { email: sam.email } });
    expect(data.clusters[0]).toMatchObject({
      name: 'My rentals',
      properties: [{ street: '100 Test Creek Dr' }],
      owners: [{ name: 'Creek LLC' }],
      property_owners: [{ share_basis_points: 10000 }],
      expenses: [{ amount_cents: 4510 }],
    });
  });

  it('covers shared clusters and nothing else', async () => {
    const sam = await createUser();
    const ana = await createUser('Ana');
    const stranger = await createUser('Stranger');
    await addMember(sam.clusterId, ana, 'viewer');
    await asPerson(sam)('rename_cluster', { clusterId: sam.clusterId, name: "Sam's houses" });
    await asPerson(stranger)(
      'create_property',
      propertyInput(stranger.clusterId, { street: '666 Secret Ln' }),
    );
    const files = await exportFor(ana);
    const folders = new Set(Object.keys(files).map((path) => path.split('/')[0]));
    expect([...folders].sort()).toEqual(['My rentals', 'READ ME.txt', "Sam's houses", 'everything.json']);
    expect(readText(files, 'everything.json')).not.toContain('666 Secret Ln');
  });

  it('cannot be tricked into writing outside its folder', async () => {
    const sam = await createUser();
    await asPerson(sam)('rename_cluster', { clusterId: sam.clusterId, name: '../../etc' });
    const paths = Object.keys(await exportFor(sam));
    expect(paths.some((path) => path.split('/').includes('..'))).toBe(false);
  });

  it('says so when a stored file cannot be found', async () => {
    const { sam, call, clusterId } = await setUp();
    const { uploadUrl } = await call('create_upload', { clusterId, kind: 'document', name: 'Lease.jpg' });
    const file = await sendFile(uploadUrl, JPEG);
    await env.FILES.delete(file.id);
    const files = await exportFor(sam);
    expect(readText(files, 'My rentals/Shared/Documents/Lease.jpg - MISSING.txt')).toContain(
      'could not be found',
    );
  });
});
