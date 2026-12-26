import { describe, expect, it } from 'vitest';
import { type LeaseInLine, takesPayments } from '../../src/shared/matching.ts';

const TODAY = '2026-12-24';
const lease = (id: string, startsOn: string, more: Partial<LeaseInLine> = {}): LeaseInLine => ({
  id,
  startsOn,
  renewsId: null,
  leftOn: null,
  isOwed: false,
  hasMoreToCome: true,
  ...more,
});
const A = lease('A', '2026-02-01');
const B = lease('B', '2027-02-01', { renewsId: 'A' });
const C = lease('C', '2028-02-01', { renewsId: 'B' });
const OWED = { isOwed: true };
const DONE = { hasMoreToCome: false };

describe('the lease that a payment from the bank is for', () => {
  it.each<[string, LeaseInLine[], string[]]>([
    ['the only one', [A], ['A']],
    [
      'the only one, also when it’s over',
      [lease('A', '2026-02-01', { ...DONE, leftOn: '2026-11-30' })],
      ['A'],
    ],
    ['the one that runs, not the renewal', [A, B], ['A']],
    ['the one that runs, however often it was renewed ahead', [A, B, C], ['A']],
    ['the renewal, once nothing more comes due before it', [{ ...A, ...DONE }, B], ['B']],
    ['the next one of several', [{ ...A, ...DONE }, B, C], ['B']],
    ['the one that is owed', [{ ...A, ...DONE, ...OWED }, B], ['A']],
    ['the one that runs, when only the renewal has a charge yet', [A, { ...B, ...OWED }], ['A']],
    [
      'the renewal that took over',
      [
        { ...A, ...DONE },
        { ...B, startsOn: '2026-12-01' },
      ],
      ['B'],
    ],
    [
      'both, when the one before still is owed',
      [
        { ...A, ...DONE, ...OWED },
        { ...B, startsOn: '2026-12-01', ...OWED },
      ],
      ['A', 'B'],
    ],
    [
      'the first lease that hasn’t started, not its renewal',
      [lease('A', '2027-03-15', DONE), lease('B', '2028-03-15', { renewsId: 'A' })],
      ['A'],
    ],
    [
      'the one they live under, when they leave before the renewal starts',
      [
        { ...A, ...DONE, leftOn: '2027-01-10' },
        { ...B, leftOn: '2027-01-10' },
      ],
      ['A'],
    ],
    ['one for each home', [A, B, lease('X', '2026-05-01')], ['A', 'X']],
    // A lease between two others can be deleted.
    ['the ones that are left of a line', [lease('C', '2026-12-01', { renewsId: 'gone' })], ['C']],
  ])('is %s', (_, leases, ids) => {
    expect([...takesPayments(leases, TODAY)].toSorted()).toEqual(ids);
  });

  it('doesn’t hang on the order in the list', () => {
    expect([...takesPayments([C, B, A], TODAY)]).toEqual(['A']);
  });
});
