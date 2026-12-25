import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { JPEG } from './samples.ts';
import {
  asAgent,
  asPerson,
  createUser,
  errorCode,
  errorMessage,
  HEATER_READ,
  propertyInput,
  sendFile,
} from './support.ts';

const TODAY = '2026-12-23';

async function setUp() {
  const sam = await createUser();
  const { clusterId } = sam;
  const call = asPerson(sam);
  const { id: propertyId } = await call('create_property', propertyInput(clusterId));
  const add = (fields: Record<string, unknown> = {}) =>
    call('create_equipment', { propertyId, kind: 'water_heater', ...fields });
  const list = () => call('list_equipment', { clusterId, propertyId });
  const addPhoto = async (kind = 'photo') => {
    const { uploadUrl } = await call('create_upload', { clusterId, propertyId, kind, name: 'label.jpg' });
    return (await sendFile(uploadUrl, JPEG)).id;
  };
  const needs = async () =>
    (await call('get_home', { today: TODAY })).homes[0].needs.map(
      ({ kind, title, due }: { kind: string; title: string; due: string | null }) => ({ kind, title, due }),
    );
  return { sam, clusterId, propertyId, call, add, list, addPhoto, needs };
}

describe('the house book', () => {
  it('keeps what is on the label', async () => {
    // #given
    const { add, list, addPhoto, propertyId } = await setUp();
    const photoId = await addPhoto();
    const label = { brand: 'Everwarm', model: 'EW-40', serial: 'A1409', madeOn: '2014-09' };
    // #when
    const { id } = await add({ ...label, photoId, warrantyUntil: '2027-03-04', name: 'Heater in the attic' });
    // #then
    expect(await list()).toMatchObject([
      {
        id,
        propertyId,
        kind: 'water_heater',
        ...label,
        photoId,
        warrantyUntil: '2027-03-04',
        name: 'Heater in the attic',
        unit: null,
      },
    ]);
  });

  it.each(['14', '2014-13', '2014-06-01', 'June 2014'])(
    'doesn’t take %s for when it was made',
    async (madeOn) => {
      const { add } = await setUp();
      expect(await errorCode(add({ madeOn }))).toBe('invalid_input');
    },
  );

  it('can be for one unit', async () => {
    // #given
    const { call, add, list, propertyId } = await setUp();
    const { units } = await call('set_units', { propertyId, units: [{ name: 'A' }, { name: 'B' }] });
    // #when
    await add({ unitId: units[1].id });
    // #then
    expect((await list())[0].unit).toBe('B');
  });

  it('only takes a photo from the same house', async () => {
    const [mine, theirs] = [await setUp(), await setUp()];
    expect(await errorCode(mine.add({ photoId: await theirs.addPhoto() }))).toBe('not_found');
  });

  it('only takes a photo, so that deleting it can’t take a receipt along', async () => {
    const { add, addPhoto } = await setUp();
    expect(await errorCode(add({ photoId: await addPhoto('receipt') }))).toBe('not_found');
  });

  it('leaves a photo that something else shows', async () => {
    // #given
    const { call, add, addPhoto, propertyId } = await setUp();
    const [inListing, onTwo] = [await addPhoto(), await addPhoto()];
    await call('create_listing', { propertyId, photoIds: [inListing] });
    const { id: first } = await add({ photoId: inListing });
    const { id: second } = await add({ photoId: onTwo });
    await add({ photoId: onTwo });
    // #when
    await call('delete_equipment', { equipmentId: first });
    await call('delete_equipment', { equipmentId: second });
    // #then
    const left = await Promise.all([inListing, onTwo].map((id) => env.FILES.head(id)));
    expect(left.map((file) => file !== null)).toEqual([true, true]);
  });

  it('drops the old photo when the owner takes a new one', async () => {
    // #given
    const { call, add, addPhoto } = await setUp();
    const [old, newer] = [await addPhoto(), await addPhoto()];
    const { id } = await add({ photoId: old });
    // #when
    await call('update_equipment', { equipmentId: id, photoId: newer });
    // #then
    expect([await env.FILES.head(old), (await env.FILES.head(newer)) !== null]).toEqual([null, true]);
  });

  it('keeps the old photo when an agent changes it, because deleting takes a yes', async () => {
    // #given
    const { sam, add, addPhoto } = await setUp();
    const [old, newer] = [await addPhoto(), await addPhoto()];
    const { id } = await add({ photoId: old });
    // #when
    await asAgent(sam)('update_equipment', { equipmentId: id, photoId: newer });
    // #then
    expect(await env.FILES.head(old)).not.toBeNull();
  });

  it('changes only what is sent', async () => {
    const { call, add, list } = await setUp();
    const { id } = await add({ brand: 'Everwarm', model: 'EW-40' });
    await call('update_equipment', { equipmentId: id, model: null, notes: 'Behind the washer' });
    expect((await list())[0]).toMatchObject({ brand: 'Everwarm', model: null, notes: 'Behind the washer' });
  });

  it('takes its photo along when it goes', async () => {
    // #given
    const { call, add, list, addPhoto } = await setUp();
    const photoId = await addPhoto();
    const { id } = await add({ photoId });
    // #when
    await call('delete_equipment', { equipmentId: id });
    // #then
    expect([await list(), await env.FILES.head(photoId)]).toEqual([[], null]);
  });

  it('asks before an agent deletes anything', async () => {
    const { sam, add, list } = await setUp();
    const { id } = await add();
    const answer = await asAgent(sam)('delete_equipment', { equipmentId: id });
    expect([typeof answer.approvalId, (await list()).length]).toEqual(['string', 1]);
  });

  it('is found by its serial number', async () => {
    const { call, add } = await setUp();
    await add({ serial: 'A1409', brand: 'Everwarm' });
    const { found } = await call('search', { query: 'a1409' });
    expect(found.map(({ kind, title }: { kind: string; title: string }) => `${kind} ${title}`)).toEqual([
      'equipment Water heater',
    ]);
  });
});

describe('a repair', () => {
  it('says which thing it is about, with its warranty', async () => {
    // #given
    const { call, add, propertyId } = await setUp();
    const { id } = await add({ warrantyUntil: '2027-03-04' });
    await add({ kind: 'refrigerator' });
    const repair = await call('create_repair', { propertyId, title: 'Water heater leaks' });
    // #when
    const { things } = await call('get_repair', { repairId: repair.id });
    // #then
    expect(things).toMatchObject([{ id, warrantyUntil: '2027-03-04' }]);
  });
});

describe('what lights the window', () => {
  it('is a warranty that ends within a month', async () => {
    const { add, needs } = await setUp();
    await add({ warrantyUntil: '2027-01-10' });
    await add({ kind: 'refrigerator', warrantyUntil: '2027-03-10' });
    expect(await needs()).toEqual([
      { kind: 'equipment', title: 'Water heater: the warranty ends', due: '2027-01-10' },
    ]);
  });

  it('goes off when the owner has seen it', async () => {
    const { call, add, needs } = await setUp();
    const { id } = await add({ warrantyUntil: '2027-01-10' });
    await call('update_equipment', { equipmentId: id, isWarrantySeen: true });
    expect(await needs()).toEqual([]);
  });

  it('stays off when something else is edited', async () => {
    // #given
    const { call, add, needs } = await setUp();
    const { id } = await add({ warrantyUntil: '2027-01-10' });
    await call('update_equipment', { equipmentId: id, isWarrantySeen: true });
    // #when
    await call('update_equipment', { equipmentId: id, warrantyUntil: '2027-01-10', notes: 'Upstairs' });
    // #then
    expect(await needs()).toEqual([]);
  });

  it('comes on again for a new warranty', async () => {
    // #given
    const { call, add, needs } = await setUp();
    const { id } = await add({ warrantyUntil: '2027-01-10' });
    await call('update_equipment', { equipmentId: id, isWarrantySeen: true });
    // #when
    await call('update_equipment', { equipmentId: id, warrantyUntil: '2027-01-12' });
    // #then
    expect((await needs()).map(({ due }: { due: string }) => due)).toEqual(['2027-01-12']);
  });

  it('is smoke alarms that are 10 years old', async () => {
    const { add, needs } = await setUp();
    await add({ kind: 'smoke_alarm', madeOn: '2016-12', name: 'Alarm in the hall' });
    await add({ kind: 'smoke_alarm', madeOn: '2020' });
    expect(await needs()).toEqual([
      { kind: 'equipment', title: 'Alarm in the hall: time for a new one', due: null },
    ]);
  });
});

describe('reading a label', () => {
  const readingWith = (sam: { id: string }, readLabel = async () => HEATER_READ) =>
    asPerson(sam as never, { tools: { readLabel } });

  it('says what it found, and keeps it, so that it isn’t sent twice', async () => {
    // #given
    const { sam, call, addPhoto } = await setUp();
    await call('set_receipt_reading', { isOn: true });
    const fileId = await addPhoto();
    let times = 0;
    const read = readingWith(sam, async () => {
      times += 1;
      return HEATER_READ;
    });
    // #when
    const answers = [await read('read_label', { fileId }), await read('read_label', { fileId })];
    // #then
    expect([answers, times]).toEqual([[HEATER_READ, HEATER_READ], 1]);
  });

  it('counts like a receipt', async () => {
    const { sam, call, addPhoto } = await setUp();
    await call('set_receipt_reading', { isOn: true });
    await readingWith(sam)('read_label', { fileId: await addPhoto() });
    expect((await call('get_receipt_reading')).reading).toMatchObject({ left: 99 });
  });

  it('needs the same yes as receipts', async () => {
    const { sam, addPhoto } = await setUp();
    const attempt = readingWith(sam)('read_label', { fileId: await addPhoto() });
    expect(await errorCode(attempt)).toBe('forbidden');
  });

  it('is only for photos', async () => {
    const { sam, call, addPhoto } = await setUp();
    await call('set_receipt_reading', { isOn: true });
    const attempt = readingWith(sam)('read_label', { fileId: await addPhoto('receipt') });
    expect(await errorMessage(attempt)).toBe('Take a photo of the label.');
  });

  it('is forgotten when the photo turns out to be a receipt', async () => {
    // #given
    const { sam, clusterId, propertyId, call, addPhoto } = await setUp();
    await call('set_receipt_reading', { isOn: true });
    const fileId = await addPhoto();
    await readingWith(sam)('read_label', { fileId });
    // #when
    await call('update_file', { fileId, kind: 'receipt' });
    // #then
    expect((await call('list_files', { clusterId, propertyId }))[0].read).toBeNull();
  });

  it('isn’t taken for a receipt in the list of files', async () => {
    const { sam, clusterId, propertyId, call, addPhoto } = await setUp();
    await call('set_receipt_reading', { isOn: true });
    await readingWith(sam)('read_label', { fileId: await addPhoto() });
    expect((await call('list_files', { clusterId, propertyId }))[0].read).toBeNull();
  });
});
