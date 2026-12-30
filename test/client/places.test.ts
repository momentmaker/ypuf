import { describe, expect, it } from 'vitest';
import { backFrom, drawnPageAt, MAP, MENU, menuPlaceOf } from '../../src/client/ui/places.ts';

describe('the menu', () => {
  it('has three places', () => {
    expect(MENU.map(({ to }) => to)).toEqual(['/', '/properties', '/money']);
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
    ['/settings', null],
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
    ['/settings', '/'],
    ['/more', '/'],
    // Its own page says where it came from.
    ['/repairs/r1', undefined],
  ])('leads back from %s', (pathname, to) => {
    expect(backFrom(pathname, null)?.to).toBe(to);
  });

  it('leads back to the same group of rentals', () => {
    expect(backFrom('/bills', 'c2')?.to).toBe('/money?cluster=c2');
  });
});

describe('the drawing on a page', () => {
  it.each([
    ['/earnings', '/earnings'],
    ['/tax-time/2026', '/tax-time'],
    ['/rent/bank', '/rent/bank'],
    // One bill, repair, or lease has its own house there.
    ['/repairs/r1', null],
    ['/properties', null],
  ])('of %s is the one that leads there', (pathname, page) => {
    expect(drawnPageAt(pathname)).toBe(page);
  });
});

describe('the map of everything', () => {
  const onTheMap = MAP.flatMap(({ pages }) => pages);

  it('has every page that the menu leads to, apart from single records and warnings', () => {
    const elsewhere = ['/leases', '/applications', '/freeze'];
    const inTheMenu = MENU.flatMap(({ leadsTo }) => leadsTo).filter((to) => !elsewhere.includes(to));
    expect(inTheMenu.filter((to) => !onTheMap.some((page) => page === to))).toEqual([]);
  });

  it('has each page once', () => {
    expect(new Set(onTheMap).size).toBe(onTheMap.length);
  });
});
