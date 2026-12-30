import { describe, expect, it } from 'vitest';
import { photosByHome } from '../../src/client/photo-wall.ts';

const HOMES = [
  { id: 'p1', name: 'Cedar' },
  { id: 'p2', name: 'Oakline' },
];
const photo = (id: string, propertyId: string | null) => ({ id, propertyId });
const groupsOf = (photos: ReturnType<typeof photo>[], homes = HOMES) =>
  photosByHome(photos, homes).map(({ name, photos: here }) => [name, here.map(({ id }) => id).join()]);

describe('photos, home by home', () => {
  it('leaves out homes without any, and ends with what isn’t filed', () => {
    expect(groupsOf([photo('a', null), photo('b', 'p2'), photo('c', 'p2')])).toEqual([
      ['Oakline', 'b,c'],
      ['Not filed yet', 'a'],
    ]);
  });

  it('never loses a photo of a home that isn’t on the list', () => {
    expect(groupsOf([photo('a', 'p1'), photo('b', 'gone')])).toEqual([
      ['Cedar', 'a'],
      ['Other photos', 'b'],
    ]);
    expect(groupsOf([photo('a', 'p1')], [])).toEqual([['Other photos', 'a']]);
  });
});
