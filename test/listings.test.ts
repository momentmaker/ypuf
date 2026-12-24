import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { JPEG, PDF, PNG } from './samples.ts';
import {
  addMember,
  asAgent,
  asPerson,
  createUser,
  errorCode,
  errorMessage,
  NOW,
  propertyInput,
  sendFile,
} from './support.ts';

const TODAY = NOW.toISOString().slice(0, 10);

const COMPLETE = {
  headline: 'Sunny three-bedroom by the creek',
  description: 'Fresh paint and a fenced yard.',
  rent: '1850.00',
  deposit: '1850.00',
  availableOn: '2027-01-15',
  leaseMonths: 12,
  pets: 'Cats and small dogs',
  parking: 'Two-car garage',
  laundry: 'Washer and dryer hookups',
  utilitiesIncluded: 'None',
  contact: 'Text me',
};

async function setUp(property: Record<string, unknown> = {}) {
  const sam = await createUser();
  const call = asPerson(sam);
  const { clusterId } = sam;
  const place = await call(
    'create_property',
    propertyInput(clusterId, { bedrooms: 3, bathrooms: 2, squareFeet: 1450, building: 'house', ...property }),
  );
  const addFile = async (name: string, overrides: Record<string, unknown> = {}, bytes = JPEG) => {
    const input = { clusterId, kind: 'photo', name, propertyId: place.id, ...overrides };
    const { uploadUrl } = await call('create_upload', input);
    return (await sendFile(uploadUrl, bytes)).id;
  };
  const list = async (fields: Record<string, unknown> = {}): Promise<string> =>
    (await call('create_listing', { propertyId: place.id, ...fields })).id;
  const read = (listingId: string) => call('get_listing', { listingId });
  return { sam, call, clusterId, propertyId: place.id as string, addFile, list, read };
}

async function setUpDuplex() {
  const place = await setUp({ building: 'duplex', kind: 'multi_family', bedrooms: 6, squareFeet: 2400 });
  const { units } = await place.call('set_units', {
    propertyId: place.propertyId,
    units: [{ name: 'A', bedrooms: 2, bathrooms: 1 }, { name: 'B' }],
  });
  return { ...place, unitA: units[0].id as string, unitB: units[1].id as string };
}

describe('a listing', () => {
  it('starts as a draft that uses what the property already says', async () => {
    // #given
    const { list, read } = await setUp();
    // #when
    const listing = await read(await list({ rent: '1850.00' }));
    // #then
    expect(listing).toMatchObject({
      status: 'draft',
      rent: '1850.00',
      unit: null,
      place: { street: '100 Test Creek Dr', type: 'House', bedrooms: 3, bathrooms: 2, squareFeet: 1450 },
    });
  });

  it('follows the property when it changes', async () => {
    // #given
    const { call, list, read, propertyId } = await setUp();
    const listingId = await list();
    // #when
    await call('update_property', { propertyId, bedrooms: 4 });
    // #then
    expect((await read(listingId)).place.bedrooms).toBe(4);
  });

  it('for a unit uses the unit’s size, and the property’s where the unit doesn’t say', async () => {
    // #given
    const { list, read, unitA } = await setUpDuplex();
    // #when
    const listing = await read(await list({ unitId: unitA }));
    // #then
    expect(listing).toMatchObject({
      unit: 'A',
      place: { type: 'Duplex', bedrooms: 2, bathrooms: 1, squareFeet: 2400 },
    });
  });

  it('refuses a unit from another property', async () => {
    const { list } = await setUp();
    const { unitA } = await setUpDuplex();
    expect(await errorCode(list({ unitId: unitA }))).toBe('not_found');
  });

  it('stays when its unit is deleted, and asks which unit it is for', async () => {
    // #given
    const { call, list, read, unitA } = await setUpDuplex();
    const listingId = await list({ unitId: unitA });
    // #when
    await call('delete_unit', { unitId: unitA });
    // #then
    expect((await read(listingId)).gaps).toContainEqual(expect.objectContaining({ field: 'unitId' }));
  });

  it('changes only what was sent, and null clears a field', async () => {
    // #given
    const { call, list, read } = await setUp();
    const listingId = await list(COMPLETE);
    // #when
    await call('update_listing', { listingId, rent: '1900.00', pets: null });
    // #then
    expect(await read(listingId)).toMatchObject({ ...COMPLETE, rent: '1900.00', pets: null });
  });

  it.each([
    ['a rent of nothing', { rent: '0.00' }],
    ['a negative deposit', { deposit: '-5.00' }],
    ['a lease of no months', { leaseMonths: 0 }],
    ['a headline on two lines', { headline: 'One\nTwo' }],
    ['a field it does not have', { rentt: '5.00' }],
  ])('refuses %s', async (_what, fields) => {
    const { list } = await setUp();
    expect(await errorCode(list(fields))).toBe('invalid_input');
  });

  it('refuses a change that changes nothing', async () => {
    const { call, list } = await setUp();
    const listingId = await list();
    expect(await errorCode(call('update_listing', { listingId }))).toBe('invalid_input');
  });

  it('goes away with its property', async () => {
    const { call, list, read, propertyId } = await setUp();
    const listingId = await list();
    await call('delete_property', { propertyId });
    expect(await errorCode(read(listingId))).toBe('not_found');
  });

  it('lists the ones that are still for rent first', async () => {
    // #given
    const { call, list, clusterId } = await setUp();
    const open = await list({ headline: 'Open' });
    const closed = await list({ headline: 'Closed' });
    await call('update_listing', { listingId: closed, status: 'closed' });
    // #when
    const listings = await call('list_listings', { clusterId });
    // #then
    expect(listings.map((one: { id: string }) => one.id)).toEqual([open, closed]);
  });

  it('can list one property’s', async () => {
    const { call, list, clusterId, propertyId } = await setUp();
    const other = await call('create_property', propertyInput(clusterId, { street: '2 Other St' }));
    await call('create_listing', { propertyId: other.id });
    const listingId = await list();
    expect(await call('list_listings', { clusterId, propertyId })).toMatchObject([{ id: listingId }]);
  });
});

describe('photos on a listing', () => {
  it('keep the order they were given in', async () => {
    // #given
    const { call, list, read, addFile } = await setUp();
    const [front, kitchen, bath] = [
      await addFile('front.jpg'),
      await addFile('kitchen.jpg'),
      await addFile('b.jpg'),
    ];
    const listingId = await list({ photoIds: [front, kitchen, bath] });
    // #when
    await call('update_listing', { listingId, photoIds: [bath, front] });
    // #then
    expect((await read(listingId)).photos.map((photo: { id: string }) => photo.id)).toEqual([bath, front]);
  });

  it('can all be taken off', async () => {
    const { call, list, read, addFile } = await setUp();
    const listingId = await list({ photoIds: [await addFile('front.jpg')] });
    await call('update_listing', { listingId, photoIds: [] });
    expect((await read(listingId)).photos).toEqual([]);
  });

  it('stay as they are when something else changes', async () => {
    const { call, list, read, addFile } = await setUp();
    const listingId = await list({ photoIds: [await addFile('front.jpg')] });
    await call('update_listing', { listingId, rent: '1900.00' });
    expect((await read(listingId)).photos).toHaveLength(1);
  });

  it('can’t be a receipt, a PDF, or another property’s', async () => {
    // #given
    const { list, addFile } = await setUp();
    const other = await setUp();
    const wrong = [
      await addFile('receipt.jpg', { kind: 'receipt' }),
      await addFile('plan.pdf', {}, PDF),
      await addFile('loose.jpg', { propertyId: undefined }),
      await other.addFile('theirs.jpg'),
    ];
    // #when
    const codes = await Promise.all(wrong.map((photo) => errorCode(list({ photoIds: [photo] }))));
    // #then
    expect(codes).toEqual(wrong.map(() => 'invalid_input'));
  });

  it('can’t be listed twice', async () => {
    const { list, addFile } = await setUp();
    const front = await addFile('front.jpg');
    expect(await errorMessage(list({ photoIds: [front, front] }))).toBe('A photo is listed twice.');
  });

  it('drop out when the file turns out to be a receipt', async () => {
    const { call, list, read, addFile } = await setUp();
    const front = await addFile('front.jpg');
    const listingId = await list({ photoIds: [front] });
    await call('update_file', { fileId: front, kind: 'receipt' });
    expect((await read(listingId)).photos).toEqual([]);
  });

  it('drop out when the file is deleted, and stay with the property when the listing is', async () => {
    // #given
    const { call, list, read, addFile, clusterId } = await setUp();
    const [front, kitchen] = [await addFile('front.jpg'), await addFile('kitchen.png', {}, PNG)];
    const listingId = await list({ photoIds: [front, kitchen] });
    // #when
    await call('delete_file', { fileId: front });
    const left = (await read(listingId)).photos;
    await call('delete_listing', { listingId });
    // #then
    expect(left).toMatchObject([{ id: kitchen }]);
    expect(await call('list_files', { clusterId })).toMatchObject([{ id: kitchen }]);
  });
});

describe('where a listing is up', () => {
  it('is only a note: recording it sends nothing anywhere', async () => {
    // #given
    const { call, list, read } = await setUp();
    const listingId = await list(COMPLETE);
    const url = 'https://www.zillow.com/homedetails/1';
    // #when
    await call('record_listing_post', { listingId, site: 'Zillow', url, postedOn: TODAY });
    // #then
    expect(await read(listingId)).toMatchObject({
      status: 'posted',
      posts: [{ site: 'Zillow', url, postedOn: TODAY, takenDownOn: null }],
    });
  });

  it('closes the listing once the last post is down', async () => {
    // #given
    const { call, list, read } = await setUp();
    const listingId = await list(COMPLETE);
    const post = async (site: string) =>
      (await call('record_listing_post', { listingId, site, postedOn: TODAY })).id;
    const [zillow, nextdoor] = [await post('Zillow'), await post('Nextdoor')];
    const status = async () => (await read(listingId)).status;
    // #when
    await call('update_listing_post', { postId: zillow, takenDownOn: TODAY });
    const afterOne = await status();
    await call('update_listing_post', { postId: nextdoor, takenDownOn: TODAY });
    // #then
    expect([afterOne, await status()]).toEqual(['posted', 'closed']);
  });

  it('says to take down what is still up when the place is rented', async () => {
    const { call, list, read } = await setUp();
    const listingId = await list(COMPLETE);
    await call('record_listing_post', { listingId, site: 'Zillow', postedOn: TODAY });
    await call('update_listing', { listingId, status: 'closed' });
    expect((await read(listingId)).gaps).toEqual([
      { field: 'posts', isNeeded: true, text: 'Take it down on Zillow.' },
    ]);
  });

  it.each(['javascript:alert(1)', 'ftp://example.com', 'zillow.com/1'])(
    'refuses %s as an address',
    async (url) => {
      const { call, list } = await setUp();
      const listingId = await list();
      const attempt = call('record_listing_post', { listingId, site: 'Zillow', url, postedOn: TODAY });
      expect(await errorCode(attempt)).toBe('invalid_input');
    },
  );

  it('can’t be claimed by setting the status', async () => {
    const { call, list } = await setUp();
    const listingId = await list();
    expect(await errorCode(call('update_listing', { listingId, status: 'posted' }))).toBe('invalid_input');
  });

  it('shows in the activity as something that was done', async () => {
    const { call, list, clusterId } = await setUp();
    const listingId = await list();
    await call('record_listing_post', { listingId, site: 'Zillow', postedOn: TODAY });
    const [entry] = await call('list_activity', { clusterId });
    expect(entry.summary).toBe('Post 100 Test Creek Dr, Round Rock on Zillow');
  });
});

describe('an agent helping with a listing', () => {
  it('can write it, check it, and record where it is up', async () => {
    // #given
    const { sam, propertyId, read } = await setUp();
    const agent = asAgent(sam);
    // #when
    const { id: listingId } = await agent('create_listing', { propertyId, ...COMPLETE });
    await agent('record_listing_post', { listingId, site: 'Zillow', postedOn: TODAY });
    // #then
    expect(await read(listingId)).toMatchObject({ status: 'posted', headline: COMPLETE.headline });
  });

  it('has to ask before it deletes one, and the request lights that house', async () => {
    // #given
    const { sam, call, list, propertyId } = await setUp();
    const listingId = await list();
    // #when
    const parked = await asAgent(sam)('delete_listing', { listingId });
    // #then
    const approval = await call('get_approval', { approvalId: parked.approvalId });
    const { homes } = await call('get_home');
    expect(parked).toMatchObject({
      status: 'needs_approval',
      summary: 'Delete listing for 100 Test Creek Dr, Round Rock',
    });
    expect(approval.propertyId).toBe(propertyId);
    expect(homes[0].needs).toMatchObject([{ kind: 'request', id: parked.approvalId }]);
  });

  it('gets everything it needs to post it from one call', async () => {
    // #given
    const { sam, list, addFile } = await setUp();
    const front = await addFile('front.jpg');
    const listingId = await list({ ...COMPLETE, photoIds: [front] });
    // #when
    const posting = await asAgent(sam)('get_posting_package', { listingId });
    // #then
    expect(posting).toMatchObject({
      address: '100 Test Creek Dr, Round Rock, TX 78664',
      description: COMPLETE.description,
      facts: expect.arrayContaining([{ label: 'Rent', value: '$1,850 a month' }]),
      photos: [{ id: front, url: `http://localhost:8787/api/files/${front}` }],
      playbook: { id: 'zillow', steps: expect.arrayContaining([expect.any(String)]) },
      rules: expect.arrayContaining([
        expect.stringContaining('password'),
        expect.stringContaining('CAPTCHA'),
      ]),
    });
  });

  it('can choose the playbook, and hears which there are when it makes one up', async () => {
    const { call, list } = await setUp();
    const listingId = await list();
    expect(await call('get_posting_package', { listingId, playbook: 'anywhere' })).toMatchObject({
      playbook: { id: 'anywhere' },
    });
    const message = await errorMessage(call('get_posting_package', { listingId, playbook: 'craigslist' }));
    expect(message).toContain('anywhere, hotpads, zillow');
  });

  it('sees which wording to change, and why', async () => {
    const { sam } = await setUp();
    const { flags, note } = await asAgent(sam)('check_wording', { text: 'Big family room. No kids.' });
    expect(flags).toMatchObject([{ words: 'No kids', level: 'change' }]);
    expect(note).toContain('can’t tell you that a listing is legal');
  });

  it('can list the playbooks', async () => {
    const { sam } = await setUp();
    const list = await asAgent(sam)('list_playbooks');
    expect(list).toContainEqual(expect.objectContaining({ id: 'zillow', checked: '2026-12-24' }));
  });

  it('can’t read another person’s listing', async () => {
    const { list } = await setUp();
    const listingId = await list();
    const stranger = await createUser('Stranger');
    expect(await errorCode(asAgent(stranger)('get_posting_package', { listingId }))).toBe('not_found');
  });
});

describe('someone who can only look', () => {
  it('can read a listing but not change it', async () => {
    // #given
    const { list, clusterId } = await setUp();
    const listingId = await list();
    const viewer = await createUser('Viewer');
    await addMember(clusterId, viewer, 'viewer');
    // #when
    const codes = await Promise.all([
      errorCode(asPerson(viewer)('get_listing', { listingId })),
      errorCode(asPerson(viewer)('update_listing', { listingId, rent: '1.00' })),
    ]);
    // #then
    expect(codes).toEqual(['no error', 'forbidden']);
  });
});

describe('the database', () => {
  it('refuses a listing for a property in another cluster', async () => {
    const { propertyId } = await setUp();
    const other = await createUser('Other');
    const attempt = env.DB.prepare(
      'INSERT INTO listings (id, cluster_id, property_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    )
      .bind(crypto.randomUUID(), other.clusterId, propertyId, TODAY, TODAY)
      .run();
    await expect(attempt).rejects.toThrow('FOREIGN KEY');
  });
});
