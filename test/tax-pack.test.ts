import { env } from 'cloudflare:workers';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { taxPack } from '../src/server/tax-pack/pack.ts';
import { JPEG, PDF } from './samples.ts';
import {
  addMember,
  asPerson,
  contextFor,
  createUser,
  errorCode,
  leaseInput,
  propertyInput,
  sendFile,
  type TestUser,
} from './support.ts';

const PAGE = 'Start here.html';

async function setUp() {
  const sam = await createUser();
  const { clusterId } = sam;
  const call = asPerson(sam);
  const { id: propertyId } = await call(
    'create_property',
    propertyInput(clusterId, { nickname: 'Creek house' }),
  );
  const spend = async (fields: Record<string, unknown> = {}, receipt?: Uint8Array<ArrayBuffer>) => {
    const { id: expenseId } = await call('create_expense', {
      clusterId,
      propertyId,
      spentOn: '2026-06-15',
      amount: '45.10',
      category: 'repairs',
      vendor: 'Home Depot',
      ...fields,
    });
    if (receipt) {
      const { uploadUrl } = await call('create_upload', {
        clusterId,
        kind: 'receipt',
        name: 'IMG_1.jpg',
        expenseId,
      });
      await sendFile(uploadUrl, receipt);
    }
    return expenseId as string;
  };
  return { sam, clusterId, call, propertyId, spend };
}

const contextOf = (user: TestUser) => contextFor({ userId: user.id, agentName: null, canWrite: true });

async function open(user: TestUser, clusterId = user.clusterId, year = 2026) {
  const response = await taxPack(contextOf(user), clusterId, year);
  const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
  const text = (path: string) => {
    const bytes = files[path];
    if (!bytes) throw new Error(`${path} is missing. The pack has: ${Object.keys(files).join(', ')}`);
    return strFromU8(bytes);
  };
  return { response, files, text, paths: Object.keys(files), page: () => text(PAGE) };
}

describe('the tax pack', () => {
  it('has the page to open first, the worksheet, and the lists behind it', async () => {
    const { sam, spend } = await setUp();
    await spend();
    expect((await open(sam)).paths).toEqual([
      PAGE,
      'Schedule E worksheet.csv',
      'Expenses.csv',
      'Rent received.csv',
    ]);
  });

  it('files each receipt by rental and by line of the form', async () => {
    const { sam, spend } = await setUp();
    await spend({}, JPEG);
    await spend({ category: 'insurance', vendor: 'State Farm', amount: '1910.00' }, PDF);
    await spend({ propertyId: null, category: 'other', vendor: null, amount: '20.00' }, JPEG);
    expect((await open(sam)).paths.filter((path) => path.startsWith('Receipts/')).sort()).toEqual([
      'Receipts/Creek house/Line 14 Repairs/2026-06-15 Home Depot 45.10.jpg',
      'Receipts/Creek house/Line 9 Insurance/2026-06-15 State Farm 1910.00.pdf',
      'Receipts/Shared by all/Line 19 Other/2026-06-15 20.00.jpg',
    ]);
  });

  it('leaves other years out', async () => {
    const { sam, spend } = await setUp();
    await spend({ spentOn: '2025-12-31', vendor: 'Last Year Inc' }, JPEG);
    await spend({ spentOn: '2027-01-01', vendor: 'Next Year Inc' }, JPEG);
    const { paths, text } = await open(sam);
    expect([paths.length, text('Expenses.csv').includes('Year Inc')]).toEqual([4, false]);
  });

  it('keeps two receipts of the same day, store, and amount apart', async () => {
    const { sam, spend } = await setUp();
    await spend({}, JPEG);
    await spend({}, JPEG);
    const receipts = (await open(sam)).paths.filter((path) => path.startsWith('Receipts/'));
    expect(new Set(receipts).size).toBe(2);
  });

  it('says so in the place of a receipt that storage lost', async () => {
    const { sam, spend } = await setUp();
    await spend({}, JPEG);
    const { objects } = await env.FILES.list();
    await env.FILES.delete(objects.map(({ key }) => key));
    expect((await open(sam)).paths.at(-1)).toMatch(/45\.10\.jpg - MISSING\.txt$/);
  });

  it('is for one cluster, and only for the people in it', async () => {
    const { clusterId } = await setUp();
    const stranger = await createUser('Stranger');
    const viewer = await createUser('Viewer');
    await addMember(clusterId, viewer, 'viewer');
    expect([
      await errorCode(taxPack(contextOf(stranger), clusterId, 2026)),
      await errorCode(taxPack(contextOf(viewer), clusterId, 2026)),
    ]).toEqual(['not_found', 'no error']);
  });
});

describe('the page to open first', () => {
  it('links every receipt to a file that is there', async () => {
    // #given
    const { sam, spend } = await setUp();
    await spend({ vendor: 'Bob’s 50% Off #1 & Sons?' }, JPEG);
    // #when
    const { page, paths } = await open(sam);
    // #then
    const links = [...page().matchAll(/href="([^"]+)"/g)].map(([, href]) => decodeURIComponent(href ?? ''));
    expect(links.length).toBeGreaterThan(0);
    expect(links.filter((link) => !paths.includes(link))).toEqual([]);
  });

  it('links every part of a split payment to its one receipt', async () => {
    // #given
    const { sam, clusterId, call, propertyId } = await setUp();
    const { expenseIds } = await call('create_payment', {
      clusterId,
      propertyId,
      spentOn: '2026-05-01',
      vendor: 'First Bank',
      amount: '1200.00',
      parts: [
        { category: 'mortgage_interest', amount: '800.00' },
        { category: 'principal', amount: '400.00' },
      ],
    });
    const { uploadUrl } = await call('create_upload', {
      clusterId,
      kind: 'receipt',
      name: 'statement.pdf',
      expenseId: expenseIds[0],
    });
    await sendFile(uploadUrl, PDF);
    // #when
    const { page, paths } = await open(sam);
    // #then
    expect(page().match(/href="Receipts/g)).toHaveLength(2);
    expect(paths.filter((path) => path.startsWith('Receipts/'))).toEqual([
      'Receipts/Creek house/Line 12 Mortgage interest paid to banks, etc/2026-05-01 First Bank 1200.00.pdf',
    ]);
  });

  it('has the totals of the worksheet', async () => {
    const { sam, spend, call, propertyId } = await setUp();
    await spend({ amount: '1045.10' });
    const { id: leaseId } = await call('create_lease', leaseInput(propertyId));
    await call('record_payment', { leaseId, paidOn: '2026-10-01', amount: '1850.00' });
    const page = (await open(sam)).page();
    expect(['$1,850.00', '$1,045.10', '$804.90'].filter((amount) => !page.includes(amount))).toEqual([]);
  });

  it('names what is missing', async () => {
    const { sam, spend } = await setUp();
    await spend({ vendor: 'No Paper Plumbing' });
    await spend({ propertyId: null, vendor: 'Everyone’s Software' });
    const page = (await open(sam)).page();
    const missing = page.slice(page.indexOf('Still open'), page.indexOf('Schedule E, part I'));
    expect(
      ['2 expenses have no receipt', 'No Paper Plumbing', '1 expense belongs to no rental', 'No rent'].filter(
        (words) => !missing.includes(words),
      ),
    ).toEqual([]);
  });

  it('names only the biggest costs without a receipt, because each one is marked in its table', async () => {
    // #given
    const { sam, spend } = await setUp();
    for (const amount of ['10.00', '60.00', '20.00', '50.00', '30.00', '40.00']) {
      await spend({ vendor: `Store ${amount}`, amount });
    }
    // #when
    const page = (await open(sam)).page();
    // #then
    const list = page.slice(page.indexOf('Still open'), page.indexOf('Schedule E, part I'));
    expect(list.match(/Store \d+/g)).toEqual(['Store 60', 'Store 50', 'Store 40', 'Store 30', 'Store 20']);
  });

  it('keeps what was paid before a rental was bought, and says that no column has it', async () => {
    // #given
    const { sam, clusterId, call, spend } = await setUp();
    const next = propertyInput(clusterId, { street: '9 Next St', purchasedOn: '2027-02-01' });
    const { id: propertyId } = await call('create_property', next);
    await spend({ propertyId, vendor: 'Early Inspector', amount: '400.00' });
    // #when
    const page = (await open(sam)).page();
    // #then
    const wanted = [
      '1 expense is from before the rental was bought, $400.00',
      '9 Next St, before it was bought',
    ];
    expect([wanted.filter((words) => !page.includes(words)), page.includes('Early Inspector')]).toEqual([
      [],
      true,
    ]);
  });

  it('doesn’t ask for a receipt that the owner said there is none of', async () => {
    const { sam, spend } = await setUp();
    await spend({ noReceipt: true });
    expect((await open(sam)).page()).not.toContain('no receipt yet');
  });

  it('never runs what somebody typed, or loads anything', async () => {
    const { sam, spend } = await setUp();
    await spend({ vendor: '<script>alert(1)</script>' });
    const page = (await open(sam)).page();
    expect([page.includes('<script'), page.includes("default-src 'none'")]).toEqual([false, true]);
  });
});

describe('the lists', () => {
  it('say where each receipt is', async () => {
    const { sam, spend } = await setUp();
    await spend({ name: 'Gutter guy' }, JPEG);
    const { text } = await open(sam);
    expect(text('Expenses.csv')).toContain(
      'Receipts/Creek house/Line 14 Repairs/2026-06-15 Home Depot 45.10.jpg',
    );
  });

  it('add up to line 3 with what was kept from a deposit', async () => {
    // #given
    const { sam, call, propertyId } = await setUp();
    const { id: leaseId } = await call(
      'create_lease',
      leaseInput(propertyId, { startsOn: '2026-01-01', endsOn: '2026-06-30', deposit: '1500.00' }),
    );
    await call('record_payment', { leaseId, paidOn: '2026-02-01', amount: '1850.00' });
    await call('end_lease', { leaseId, movedOutOn: '2026-06-30' });
    const deductions = [{ what: 'Broken blinds', amount: '120.00' }];
    await call('settle_deposit', { leaseId, settledOn: '2026-07-10', deductions });
    // #when
    const rent = (await open(sam)).text('Rent received.csv');
    // #then
    expect(rent.trim().split('\r\n').slice(1)).toEqual([
      '2026-02-01,Creek house,Dana Ruiz,Rent,1850.00,',
      '2026-07-10,Creek house,Dana Ruiz,Kept from the deposit,120.00,Broken blinds',
    ]);
  });
});
