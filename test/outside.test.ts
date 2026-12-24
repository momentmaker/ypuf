import { describe, expect, it } from 'vitest';
import type { Home } from '../src/shared/home.ts';
import { type Outside, outsideWords } from '../src/shared/outside.ts';
import { asPerson, createUser, leaseInput, propertyInput, type TestUser } from './support.ts';

const MONDAY = '2026-12-28';

async function withRental() {
  const sam: TestUser = await createUser();
  const call = asPerson(sam);
  const { id: propertyId } = await call('create_property', propertyInput(sam.clusterId));
  const outside = async (today = MONDAY): Promise<Outside[]> =>
    ((await call('get_home', { today })) as Home).homes[0]?.outside ?? [];
  return { sam, call, propertyId, outside };
}

async function withVisit(scheduledOn: string) {
  const { call, propertyId, sam, ...rest } = await withRental();
  const { id: vendorId } = await call('create_vendor', { clusterId: sam.clusterId, name: 'Ray' });
  const { id: repairId } = await call('create_repair', { propertyId, title: 'Sink' });
  await call('schedule_repair', { repairId, vendorId, scheduledOn, arrival: '9 to 11' });
  return { call, repairId, ...rest };
}

describe('outside a house', () => {
  it('is nothing on an ordinary day', async () => {
    const { outside } = await withRental();
    expect(await outside()).toEqual([]);
  });

  it('is a van on the day someone comes', async () => {
    const { outside } = await withVisit(MONDAY);
    expect(await outside()).toEqual([{ kind: 'visit', who: 'Ray', arrival: '9 to 11' }]);
  });

  it('is no van the day before, or once the work is done', async () => {
    // #given
    const { call, repairId, outside } = await withVisit(MONDAY);
    const before = await outside('2026-12-27');
    // #when
    await call('finish_repair', { repairId, doneOn: MONDAY });
    // #then
    expect([before, await outside()]).toEqual([[], []]);
  });

  it('is a sign while an ad is up', async () => {
    // #given
    const { call, propertyId, outside } = await withRental();
    const { id: listingId } = await call('create_listing', { propertyId });
    const draft = await outside();
    // #when
    await call('record_listing_post', { listingId, site: 'Zillow', postedOn: MONDAY });
    // #then
    expect([draft, await outside()]).toEqual([[], [{ kind: 'sign' }]]);
  });

  it('is a truck on the day a lease starts', async () => {
    const { call, propertyId, outside } = await withRental();
    await call('create_lease', { ...leaseInput(propertyId), startsOn: MONDAY, endsOn: '2027-12-27' });
    expect(await outside()).toEqual([{ kind: 'moving', isIn: true }]);
  });

  it.each([
    ['Monday', true],
    ['Tuesday', false],
  ])('has bins on a Monday when the trash goes on %s', async (trashDay, isToday) => {
    const { call, propertyId, outside } = await withRental();
    await call('create_sticker', { propertyId, trashDay });
    expect(await outside()).toEqual([{ kind: 'bins', isToday }]);
  });

  it('has one set of bins for a building with a sticker in each unit', async () => {
    // #given
    const { call, propertyId, outside } = await withRental();
    await call('set_units', { propertyId, units: [{ name: 'A' }, { name: 'B' }] });
    const { units } = await call('get_property', { propertyId });
    // #when
    for (const { id: unitId } of units)
      await call('create_sticker', { propertyId, unitId, trashDay: 'Monday' });
    // #then
    expect(await outside()).toHaveLength(1);
  });
});

describe('the words for what’s outside', () => {
  it.each<[Outside, string]>([
    [{ kind: 'visit', who: 'Ray', arrival: '9 to 11' }, 'Ray today, 9 to 11'],
    [{ kind: 'visit', who: null, arrival: null }, 'A repair visit today'],
    [{ kind: 'sign' }, 'For rent'],
    [{ kind: 'moving', isIn: true }, 'Moving in today'],
    [{ kind: 'moving', isIn: false }, 'Moving out today'],
    [{ kind: 'bins', isToday: true }, 'Trash day today'],
    [{ kind: 'bins', isToday: false }, 'Trash goes out tonight'],
  ])('%o', (outside, words) => {
    expect(outsideWords(outside)).toBe(words);
  });
});
