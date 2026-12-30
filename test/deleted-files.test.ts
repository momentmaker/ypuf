import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { forgetOldDeletedFiles, sweepDeletedFiles } from '../src/server/files.ts';
import { readSettings } from '../src/server/settings.ts';
import { DAYS_DELETED_FILES_STAY } from '../src/shared/records.ts';
import { JPEG, photoFromCamera } from './samples.ts';
import { asAgent, asPerson, createUser, errorCode, NOW, propertyInput, sendFile } from './support.ts';

const DAY = 24 * 60 * 60 * 1000;

async function setUp() {
  const sam = await createUser();
  const { clusterId } = sam;
  const call = asPerson(sam);
  const property = await call('create_property', propertyInput(clusterId));
  const add = async (overrides: Record<string, unknown> = {}, bytes: Uint8Array<ArrayBuffer> = JPEG) => {
    const input = { clusterId, kind: 'photo', name: 'front.jpg', propertyId: property.id, ...overrides };
    const { uploadUrl } = await call('create_upload', input);
    return sendFile(uploadUrl, bytes);
  };
  const isStored = async (id: string) => (await env.FILES.head(id)) !== null;
  const deleted = () => call('list_deleted_files', { clusterId });
  const putBack = (...fileIds: string[]) => call('put_back_files', { clusterId, fileIds });
  const shown = () => call('list_files', { clusterId });
  return { sam, clusterId, call, property, add, isStored, deleted, putBack, shown };
}

describe('a deleted file', () => {
  it('waits where its owner can find it', async () => {
    const { call, add, shown, deleted } = await setUp();
    const { id } = await add();
    await call('delete_file', { fileId: id });
    expect([await shown(), await deleted()]).toEqual([
      [],
      [
        {
          id,
          name: 'front.jpg',
          kind: 'photo',
          contentType: 'image/jpeg',
          sizeBytes: JPEG.length,
          deletedAt: NOW.toISOString(),
          goneAt: new Date(NOW.getTime() + DAYS_DELETED_FILES_STAY * DAY).toISOString(),
        },
      ],
    ]);
  });

  it('comes back exactly as it was', async () => {
    // #given
    const { call, add, shown, putBack } = await setUp();
    const { id } = await add({}, photoFromCamera({ takenAt: '2019:03:02 14:05:09' }));
    const before = await shown();
    await call('delete_file', { fileId: id });

    // #when
    await putBack(id);

    // #then
    expect(await shown()).toEqual(before);
  });

  it('comes back to its listing and to the thing whose label it shows', async () => {
    // #given
    const { call, add, property, putBack } = await setUp();
    const [front, label] = [await add(), await add({ name: 'label.jpg' })];
    const { id: listingId } = await call('create_listing', { propertyId: property.id, photoIds: [front.id] });
    const thing = await call('create_equipment', {
      propertyId: property.id,
      kind: 'water_heater',
      photoId: label.id,
    });
    for (const { id: fileId } of [front, label]) await call('delete_file', { fileId });

    // #when
    await putBack(front.id, label.id);

    // #then
    const { photos } = await call('get_listing', { listingId });
    const row = await env.DB.prepare('SELECT photo_id FROM equipment WHERE id = ?')
      .bind(thing.id)
      .first('photo_id');
    expect([photos.map(({ id }: { id: string }) => id), row]).toEqual([[front.id], label.id]);
  });

  it('comes back to the sticker that showed it', async () => {
    // #given
    const { call, add, property, clusterId, putBack } = await setUp();
    const { id: waterPhotoId } = await add({ name: 'valve.jpg' });
    await call('create_sticker', { propertyId: property.id, waterPhotoId });
    const shown = async () => (await call('list_stickers', { clusterId }))[0].waterPhotoId;
    await call('delete_file', { fileId: waterPhotoId });
    const before = await shown();

    // #when
    await putBack(waterPhotoId);

    // #then
    expect([before, await shown()]).toEqual([null, waterPhotoId]);
  });

  it('is gone for good after a while', async () => {
    // #given
    const { call, add, deleted, isStored } = await setUp();
    const { id } = await add();
    await call('delete_file', { fileId: id });

    // #when
    await forgetOldDeletedFiles(env.DB, new Date(NOW.getTime() + DAYS_DELETED_FILES_STAY * DAY));
    await sweepDeletedFiles(env.DB, env.FILES, NOW);

    // #then
    expect([await deleted(), await isStored(id)]).toEqual([[], false]);
  });

  it('stays until then', async () => {
    const { call, add, deleted } = await setUp();
    const { id } = await add();
    await call('delete_file', { fileId: id });
    await forgetOldDeletedFiles(env.DB, new Date(NOW.getTime() + DAYS_DELETED_FILES_STAY * DAY - 1));
    expect(await deleted()).toMatchObject([{ id }]);
  });

  it('can go for good right away', async () => {
    const { call, clusterId, add, deleted, isStored } = await setUp();
    const { id } = await add();
    await call('delete_file', { fileId: id });
    await call('delete_files_for_good', { clusterId, fileIds: [id] });
    expect([await deleted(), await isStored(id)]).toEqual([[], false]);
  });

  it('only goes for good after it was deleted', async () => {
    const { call, clusterId, add, isStored } = await setUp();
    const { id } = await add();
    const code = await errorCode(call('delete_files_for_good', { clusterId, fileIds: [id] }));
    expect([code, await isStored(id)]).toEqual(['not_found', true]);
  });

  it('goes away with its property', async () => {
    const { call, add, property, deleted, isStored } = await setUp();
    const { id } = await add();
    await call('delete_file', { fileId: id });
    await call('delete_property', { propertyId: property.id });
    expect([await deleted(), await isStored(id)]).toEqual([[], false]);
  });

  it('keeps its bytes when an old copy of it is forgotten after it came back', async () => {
    // #given
    const { call, add, isStored, putBack } = await setUp();
    const { id } = await add();
    await call('delete_file', { fileId: id });
    await putBack(id);

    // #when
    await forgetOldDeletedFiles(env.DB, new Date(NOW.getTime() + 2 * DAYS_DELETED_FILES_STAY * DAY));
    await sweepDeletedFiles(env.DB, env.FILES, NOW);

    // #then
    expect(await isStored(id)).toBe(true);
  });

  it('takes no room, and the oldest ones give way first when the room is needed', async () => {
    // #given
    const { sam, add, deleted } = await setUp();
    const settings = { ...readSettings(env), storageLimitBytes: JPEG.length * 3 };
    const at = (ms: number) => asPerson(sam, { now: new Date(NOW.getTime() + ms), tools: { settings } });
    const files = [await add({ name: '1.jpg' }), await add({ name: '2.jpg' }), await add({ name: '3.jpg' })];

    // #when
    for (const [i, { id: fileId }] of files.entries()) {
      if (i === 2) await add({ name: '4.jpg' });
      await at(i)('delete_file', { fileId });
    }

    // #then
    const { storageUsedBytes } = await at(3)('get_account');
    expect([storageUsedBytes, (await deleted()).map(({ name }: { name: string }) => name)]).toEqual([
      JPEG.length,
      ['3.jpg', '2.jpg'],
    ]);
  });

  it('stays deleted when there is no room for it', async () => {
    // #given
    const { sam, call, clusterId, add, deleted } = await setUp();
    const settings = { ...readSettings(env), storageLimitBytes: JPEG.length * 2 };
    const full = asPerson(sam, { tools: { settings } });
    const { id } = await add();
    await call('delete_file', { fileId: id });
    await add({ name: 'new 1.jpg' });
    await add({ name: 'new 2.jpg' });

    // #when
    const code = await errorCode(full('put_back_files', { clusterId, fileIds: [id] }));

    // #then
    expect([code, await deleted()]).toMatchObject(['limit_reached', [{ id }]]);
  });

  it('can’t be put back by somebody else', async () => {
    const { call, add } = await setUp();
    const other = await setUp();
    const { id } = await add();
    await call('delete_file', { fileId: id });
    expect(await errorCode(other.putBack(id))).toBe('not_found');
  });

  it('can be looked at by those who may put it back, and nobody else', async () => {
    // #given
    const { call, add } = await setUp();
    const other = await setUp();
    const { id: fileId } = await add();
    await call('delete_file', { fileId });

    // #when
    const file = await call('read_deleted_file', { fileId });

    // #then
    const codes = [
      await errorCode(call('read_file', { fileId })),
      await errorCode(other.call('read_deleted_file', { fileId })),
    ];
    expect([file.file.name, ...codes]).toEqual(['front.jpg', 'not_found', 'not_found']);
  });

  it('is for people: an AI doesn’t hear about any of it', async () => {
    const { sam, clusterId } = await setUp();
    expect(await errorCode(asAgent(sam)('list_deleted_files', { clusterId }))).toBe('forbidden');
  });
});

describe('cleaning up after many deleted files', () => {
  it('never asks storage to delete more than 1,000 things at once', async () => {
    // #given
    const add = env.DB.prepare('INSERT INTO deleted_files (id) VALUES (?)');
    await env.DB.batch(Array.from({ length: 600 }, () => add.bind(crypto.randomUUID())));
    const asked: number[] = [];
    const files = { delete: async (keys: string[]) => void asked.push(keys.length) } as unknown as R2Bucket;
    // #when
    await sweepDeletedFiles(env.DB, files, NOW);
    // #then
    expect([asked.length > 1, Math.max(...asked) <= 1000]).toEqual([true, true]);
  });
});
