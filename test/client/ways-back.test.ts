import { describe, expect, it } from 'vitest';
import { arriveAt, wayBackFrom } from '../../src/client/ui/ways-back.ts';

const LEASE = '/leases/l1';
const RENT = { to: '/rent', label: 'Rent' };

/** Goes from page to page, and says where the last one leads back to. */
function after(...visits: [pathname: string, state?: object][]): string | undefined {
  let way: string | undefined;
  for (const [pathname, state] of visits) {
    way = wayBackFrom(pathname, state)?.to;
    arriveAt(pathname, state);
  }
  return way;
}

describe('the way back from a page', () => {
  it('leads to where the link was', () => {
    expect(after(['/rent'], [LEASE, { back: RENT }])).toBe('/rent');
  });

  it('is still there after a look at a page under it', () => {
    expect(after(['/rent'], [LEASE, { back: RENT }], [`${LEASE}/edit`], [LEASE])).toBe('/rent');
  });

  it('is still there after the way back from somewhere else', () => {
    expect(after(['/rent'], [LEASE, { back: RENT }], ['/signings/s1'], [LEASE, { isReturn: true }])).toBe(
      '/rent',
    );
  });

  it('is still there when something changes in the address', () => {
    expect(after(['/rent'], [LEASE, { back: RENT }], [LEASE])).toBe('/rent');
  });

  it('is the usual one for somebody who comes from another page', () => {
    expect(after(['/rent'], [LEASE, { back: RENT }], ['/properties/p1'], [LEASE])).toBeUndefined();
  });

  it('is the usual one after a way back that began somewhere else', () => {
    const way = after([LEASE, { back: RENT }], ['/search'], ['/repairs/r1'], [LEASE, { isReturn: true }]);
    expect(way).toBeUndefined();
  });

  it('is the usual one on a page that starts with the same letters', () => {
    expect(after(['/rent'], [LEASE, { back: RENT }], ['/leases/l11'], [LEASE])).toBeUndefined();
  });
});
