import { beforeAll, describe, expect, it } from 'vitest';
import type { Found } from '../src/shared/search.ts';
import { JPEG } from './samples.ts';
import {
  addMember,
  asAgent,
  asPerson,
  type Caller,
  createUser,
  errorCode,
  leaseInput,
  propertyInput,
  sendFile,
  type TestUser,
} from './support.ts';

let sam: TestUser;
let call: Caller;
let ids: Record<string, string>;

/** Such as "expense Home Depot". */
const look = async (query: string, as: Caller = call): Promise<string[]> =>
  (await as('search', { query })).found.map(({ kind, title }: Found) => `${kind} ${title}`);

beforeAll(async () => {
  sam = await createUser();
  const { clusterId } = sam;
  call = asPerson(sam);
  const property = await call('create_property', propertyInput(clusterId, { nickname: 'Creek house' }));
  const propertyId = property.id;
  const expense = await call('create_expense', {
    clusterId,
    propertyId,
    spentOn: '2026-06-15',
    amount: '1086.42',
    category: 'repairs',
    vendor: 'Home Depot',
    name: 'Paint',
    description: '100% cotton drop cloth',
  });
  const lease = await call('create_lease', leaseInput(propertyId));
  const repair = await call('create_repair', {
    propertyId,
    title: 'Kitchen sink leaks',
    details: 'Since Monday',
  });
  await call('create_vendor', { clusterId, name: 'Bluebonnet Plumbing', phone: '(512) 555-0110' });
  await call('create_vendor', { clusterId, name: 'Dotty Roofing', phone: '512.555.0123' });
  await call('create_vendor', { clusterId, name: 'Night Locksmith', notes: 'After 6 call 512-555-0177' });
  await call('create_bill', { propertyId, title: 'HOA dues', category: 'other', dueOn: '2027-01-10' });
  const { uploadUrl } = await call('create_upload', {
    clusterId,
    kind: 'document',
    name: 'Survey.jpg',
    propertyId,
  });
  const file = await sendFile(uploadUrl, JPEG);
  ids = { propertyId, expenseId: expense.id, leaseId: lease.id, repairId: repair.id, fileId: file.id };
});

describe('search', () => {
  it.each([
    ['a store', 'home dep', 'expense Home Depot'],
    ['the owner’s word for a cost', 'paint', 'expense Home Depot'],
    ['an amount', '$1,086.42', 'expense Home Depot'],
    ['a day', '2026-06-15', 'expense Home Depot'],
    ['words from different places, in any order', 'cloth depot', 'expense Home Depot'],
    ['a tenant', 'dana', 'lease Dana Ruiz'],
    ['a tenant’s email', 'dana@example', 'lease Dana Ruiz'],
    ['a rental by its street', 'test creek', 'property Creek house'],
    ['something that broke', 'SINK', 'repair Kitchen sink leaks'],
    ['a vendor by phone', '555-0110', 'vendor Bluebonnet Plumbing'],
    ['a phone number without its marks', '5125550110', 'vendor Bluebonnet Plumbing'],
    ['a phone number with other marks', '512-555-0110', 'vendor Bluebonnet Plumbing'],
    ['a phone number with spaces', '(512) 555 0110', 'vendor Bluebonnet Plumbing'],
    ['a phone number with its country', '+1 512 555 0110', 'vendor Bluebonnet Plumbing'],
    ['the first half of a phone number', '512555', 'vendor Bluebonnet Plumbing'],
    ['the first half of a phone number with its mark', '512-555', 'vendor Bluebonnet Plumbing'],
    ['a phone number that was saved with dots', '512.555.0123', 'vendor Dotty Roofing'],
    ['a phone number that was saved with dots, without them', '5125550123', 'vendor Dotty Roofing'],
    ['a phone number in a note', '(512) 555-0177', 'vendor Night Locksmith'],
    ['a month', '2026-06', 'expense Home Depot'],
    ['an amount and a day', '1086.42 2026-06-15', 'expense Home Depot'],
    ['a bill', 'hoa', 'bill HOA dues'],
    ['a paper', 'survey', 'file Survey.jpg'],
  ])('finds %s', async (_, query, wanted) => {
    expect(await look(query)).toContain(wanted);
  });

  it('needs every word', async () => {
    expect(await look('depot plumbing')).toEqual([]);
  });

  it('takes a % and a _ for what they are', async () => {
    expect([await look('100%'), await look('100_'), await look('__')]).toEqual([
      ['expense Home Depot'],
      [],
      [],
    ]);
  });

  it('takes a long word, which a pattern in D1 can’t be', async () => {
    expect(await look('x'.repeat(90))).toEqual([]);
  });

  it('says where each thing is and what it’s about', async () => {
    const { found } = await call('search', { query: 'depot' });
    expect(found).toEqual([
      {
        kind: 'expense',
        id: ids.expenseId,
        clusterId: sam.clusterId,
        propertyId: ids.propertyId,
        title: 'Home Depot',
        detail: 'Paint, 100% cotton drop cloth',
        place: 'Creek house',
        on: '2026-06-15',
        amount: '1086.42',
      },
    ]);
  });

  it('puts the newest of each kind first, and only so many', async () => {
    const { clusterId } = await createUser('Many').then(async (many) => {
      const spend = asPerson(many);
      for (let day = 1; day <= 12; day++) {
        await spend('create_expense', {
          clusterId: many.clusterId,
          spentOn: `2026-03-${String(day).padStart(2, '0')}`,
          amount: '5.00',
          category: 'supplies',
          vendor: 'Many Store',
        });
      }
      const { found, hasMore } = await spend('search', { query: 'many' });
      expect([found.length, found[0].on, hasMore]).toEqual([10, '2026-03-12', ['expense']]);
      return many;
    });
    expect(clusterId).toBeTruthy();
  });

  it('never shows anything from a cluster the person isn’t in', async () => {
    const stranger = await createUser('Stranger');
    expect(await look('depot', asPerson(stranger))).toEqual([]);
  });

  it('shortens a long story and leaves out the period at its end', async () => {
    const details = `It drips. ${'And drips '.repeat(40)}still.`;
    await call('create_repair', { propertyId: ids.propertyId, title: 'Faucet A', details: 'It drips.' });
    await call('create_repair', { propertyId: ids.propertyId, title: 'Faucet B', details });
    const { found } = await call('search', { query: 'faucet' });
    const detailOf = (title: string) => found.find((one: Found) => one.title === title).detail;
    const [short, long] = [detailOf('Faucet A'), detailOf('Faucet B')];
    expect([short, long.length <= 141, long.endsWith('…')]).toEqual(['It drips', true, true]);
  });

  it('is for viewers and agents, too', async () => {
    const viewer = await createUser('Viewer');
    await addMember(sam.clusterId, viewer, 'viewer');
    expect(await look('depot', asAgent(viewer, { canWrite: false }))).toEqual(['expense Home Depot']);
  });

  it.each(['', ' ', 'a'])('asks for more than “%s”', async (query) => {
    expect(await errorCode(call('search', { query }))).toBe('invalid_input');
  });
});
