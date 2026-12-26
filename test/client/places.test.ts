import { describe, expect, it } from 'vitest';
import { backFrom, MENU, menuPlaceOf } from '../../src/client/ui/places.ts';

describe('the menu', () => {
  it('has three places, and one for everything else', () => {
    expect(MENU.map(({ to }) => to)).toEqual(['/', '/properties', '/money', '/more']);
  });

  it.each([
    ['/', '/'],
    ['/properties/p1', '/properties'],
    ['/leases/l1/rooms', '/properties'],
    ['/repairs/r1', '/properties'],
    ['/listings', '/properties'],
    ['/rent', '/money'],
    ['/rent/bank', '/money'],
    ['/expenses', '/money'],
    ['/taxes/p1', '/money'],
    ['/tax-time/2026', '/money'],
    ['/more', '/more'],
    ['/settings', '/more'],
    ['/mailbox', null],
  ])('knows where %s belongs', (pathname, place) => {
    expect(menuPlaceOf(pathname)).toBe(place);
  });

  it.each([
    ['/bills', '/money'],
    ['/papers', '/properties'],
    ['/freeze', '/properties'],
    ['/rent/bank', '/money'],
    ['/tax-time/2026', '/money'],
    ['/money', undefined],
    ['/settings', undefined],
    // Its own page says where it came from.
    ['/repairs/r1', undefined],
  ])('leads back from %s', (pathname, to) => {
    expect(backFrom(pathname, null)?.to).toBe(to);
  });

  it('leads back to the same group of rentals', () => {
    expect(backFrom('/bills', 'c2')?.to).toBe('/money?cluster=c2');
  });
});
