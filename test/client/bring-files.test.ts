import { afterEach, describe, expect, it, vi } from 'vitest';
import { bringFiles } from '../../src/client/bring-files.ts';

const NAMES = ['one', 'two', 'three', 'four'];

/** Stands in for the server. It remembers what it was sent, and answers with an error for the ids in `refuses`. */
function pretendServer(inBucket: string[], refuses: Record<string, string> = {}) {
  const asked: string[] = [];
  const files = NAMES.map((id) => ({ id, path: `Photos/${id}.jpg`, isInBucket: inBucket.includes(id) }));
  vi.stubGlobal('fetch', async (url: string, { method }: RequestInit) => {
    if (url === '/api/op/list_files_to_come') return Response.json({ files, hasBucket: inBucket.length > 0 });
    asked.push(`${method} ${url}`);
    const id = url.split('/')[3] ?? '';
    const code = refuses[id];
    return code ? Response.json({ error: { code, message: 'No.' } }, { status: 400 }) : Response.json({ id });
  });
  return asked;
}

const backupWith = (...ids: string[]) => ({
  find: (path: string) =>
    ids.some((id) => path.endsWith(`/${id}.jpg`)) ? async () => new Blob(['a photo']) : null,
});

describe('bringing back the files of a backup', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sends what is in the ZIP and counts what isn’t', async () => {
    const asked = pretendServer([]);
    expect(await bringFiles(backupWith('one', 'three'), () => {})).toBe(2);
    expect(asked.sort()).toEqual(['PUT /api/files/one', 'PUT /api/files/three']);
  });

  it('has the rest fetched from the bucket', async () => {
    const asked = pretendServer(NAMES);
    expect(await bringFiles(backupWith('one'), () => {})).toBe(0);
    expect(asked.sort()).toEqual([
      'POST /api/files/four/fetch',
      'POST /api/files/three/fetch',
      'POST /api/files/two/fetch',
      'PUT /api/files/one',
    ]);
  });

  it('works without a ZIP when the bucket has them all', async () => {
    const asked = pretendServer(NAMES);
    expect(await bringFiles(null, () => {})).toBe(0);
    expect(asked).toHaveLength(4);
  });

  it('goes on when some of them were never in the bucket', async () => {
    const asked = pretendServer(['three']);
    expect(await bringFiles(null, () => {})).toBe(3);
    expect(asked).toEqual(['POST /api/files/three/fetch']);
  });

  it('goes on after one file that can’t be used', async () => {
    const asked = pretendServer(NAMES, { two: 'not_found' });
    expect(await bringFiles(null, () => {})).toBe(1);
    expect(asked).toHaveLength(4);
  });

  it('stops when none of them would make it', async () => {
    const asked = pretendServer(NAMES, { one: 'limit_reached' });
    await expect(bringFiles(null, () => {})).rejects.toMatchObject({ code: 'limit_reached' });
    expect(asked.length).toBeLessThan(4);
  });

  it('says how many are left', async () => {
    pretendServer(NAMES);
    const left: number[] = [];
    await bringFiles(null, (count) => left.push(count));
    expect(left).toEqual([4, 3, 2, 1, 0]);
  });
});
