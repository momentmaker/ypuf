import { downloadZip } from 'client-zip';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { type ChosenFile, openBackup } from '../../src/client/backup-file.ts';

const PHOTO = 'My rentals/100 Test Creek Dr, Round Rock/Photos/Café.jpg';
const everything = (overrides: Record<string, unknown> = {}) =>
  JSON.stringify({
    format: 'ypuf-export',
    version: 1,
    exportedAt: '2026-12-23T18:00:00.000Z',
    folder: null,
    account: { id: 'sam' },
    clusters: [{ id: 'one', name: 'My rentals' }],
    ...overrides,
  });

const zipOf = async (files: Record<string, string>): Promise<Blob> =>
  downloadZip(Object.entries(files).map(([name, input]) => ({ name, input }))).blob();

const chosen = (blob: Blob, path = 'ypuf-export-2026-12-23.zip'): ChosenFile => ({ path, blob });
const text = (words: string) => new Blob([words]);

const textAt = async (files: ChosenFile[], path: string) =>
  (await openBackup(files))
    .find(path)?.()
    .then((b) => b.text());
const problemWith = (files: ChosenFile[]) =>
  openBackup(files).then(
    () => null,
    (error: Error) => error.message,
  );

describe('a backup someone chose', () => {
  it('is read from the ZIP that ypuf made', async () => {
    const zip = await zipOf({ 'READ ME.txt': 'Hi', 'everything.json': everything(), [PHOTO]: 'a photo' });
    expect(await openBackup([chosen(zip)])).toMatchObject({
      madeAt: '2026-12-23T18:00:00.000Z',
      accountId: 'sam',
      folder: null,
      clusters: [{ id: 'one', name: 'My rentals' }],
    });
  });

  it('has its files', async () => {
    const zip = await zipOf({ 'everything.json': everything(), [PHOTO]: 'a photo' });
    expect(await textAt([chosen(zip)], PHOTO)).toBe('a photo');
  });

  it('says when a file is not in it', async () => {
    const zip = await zipOf({ 'everything.json': everything() });
    expect((await openBackup([chosen(zip)])).find(PHOTO)).toBeNull();
  });

  it('can be packed again by the person’s computer', async () => {
    const zip = new Blob([
      zipSync({
        'ypuf-export/everything.json': strToU8(everything()),
        [`ypuf-export/${PHOTO}`]: strToU8('a photo '.repeat(1000)),
        [`__MACOSX/ypuf-export/${PHOTO}`]: strToU8('junk'),
      }),
    ]);
    expect(await textAt([chosen(zip)], PHOTO)).toBe('a photo '.repeat(1000));
  });

  it('can be a folder, because some computers unpack a ZIP on their own', async () => {
    const files = [
      chosen(text(everything()), 'ypuf-export/everything.json'),
      chosen(text('a photo'), `ypuf-export/${PHOTO.normalize('NFD')}`),
    ];
    expect(await textAt(files, PHOTO)).toBe('a photo');
  });

  it('can be the folder of a weekly backup, and is the newest one in there', async () => {
    const day = async (exportedAt: string) => zipOf({ 'everything.json': everything({ exportedAt }) });
    const files = [
      chosen(await day('2026-12-16T18:00:00.000Z'), 'sam/Records/2026-12-16.zip'),
      chosen(await day('2026-12-23T18:00:00.000Z'), 'sam/Records/2026-12-23.zip'),
      chosen(text('a photo'), `sam/Files/${PHOTO}`),
    ];
    const backup = await openBackup(files);
    expect(backup.madeAt).toBe('2026-12-23T18:00:00.000Z');
    expect(await (await backup.find(`Files/${PHOTO}`)?.())?.text()).toBe('a photo');
  });

  it('is found among other ZIPs, even broken ones', async () => {
    const zip = await zipOf({ 'everything.json': everything(), [PHOTO]: 'a photo' });
    const files = [
      chosen(text('half of a download'), 'Downloads/zoom.zip'),
      chosen(zip, 'Downloads/ypuf-export-2026-12-23.zip'),
      chosen(await zipOf({ 'photo.jpg': 'a photo' }), 'Downloads/album.zip'),
    ];
    expect(await textAt(files, PHOTO)).toBe('a photo');
  });

  it.each([
    ['another ZIP', async () => chosen(await zipOf({ 'photo.jpg': 'a photo' }))],
    ['something that isn’t a ZIP', async () => chosen(text('hello'))],
    ['nothing at all', async () => chosen(text(''))],
    ['a photo', async () => chosen(text('a photo'), 'photo.jpg')],
    ['another program’s data', async () => chosen(await zipOf({ 'everything.json': '{"format":"other"}' }))],
    ['a broken data file', async () => chosen(await zipOf({ 'everything.json': '{' }))],
  ])('is not %s', async (_what, file) => {
    expect(await problemWith([await file()])).toContain('isn’t a ypuf backup');
  });

  it('can’t be from a ypuf that came later', async () => {
    const zip = await zipOf({ 'everything.json': everything({ version: 2 }) });
    expect(await problemWith([chosen(zip)])).toContain('newer');
  });

  const tooBig = async () => {
    const zip = new Uint8Array(await (await zipOf({ 'everything.json': everything() })).arrayBuffer());
    zip.fill(0xff, zip.length - 6, zip.length - 2);
    return new Blob([zip]);
  };

  it('is never an older one because the newest is too big to look into', async () => {
    const older = await zipOf({ 'everything.json': everything() });
    const files = [
      chosen(await tooBig(), 'Downloads/ypuf-export-2026-12-23.zip'),
      chosen(older, 'Downloads/ypuf-export-2026-06-01.zip'),
    ];
    expect(await problemWith(files)).toContain('folder');
  });

  it('is asked for as a folder when the ZIP is too big to look into', async () => {
    expect(await problemWith([chosen(await tooBig())])).toContain('folder');
  });
});
