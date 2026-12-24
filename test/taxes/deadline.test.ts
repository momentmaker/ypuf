import { describe, expect, it } from 'vitest';
import { nextSeason, protestDeadline, seasonOf } from '../../src/server/taxes/deadline.ts';

describe('the last day to protest', () => {
  it.each([
    ['is May 15 when that is a weekday', 2026, null, '2026-05-15'],
    ['moves to Monday when May 15 is a Saturday', 2027, null, '2027-05-17'],
    ['stays May 15 when the notice came early', 2026, '2026-04-10', '2026-05-15'],
    ['is 30 days after a late notice', 2026, '2026-05-04', '2026-06-03'],
    ['skips a weekend', 2026, '2026-05-07', '2026-06-08'],
    ['skips Memorial Day', 2026, '2026-04-25', '2026-05-26'],
    ['skips Juneteenth and the weekend after it', 2026, '2026-05-20', '2026-06-22'],
    ['skips Labor Day', 2026, '2026-08-08', '2026-09-08'],
  ])('%s', (_what, taxYear, noticeDate, deadline) => {
    expect(protestDeadline(taxYear, noticeDate)).toBe(deadline);
  });
});

describe('the season', () => {
  it('is open on the last day', () => {
    expect(seasonOf(2026, '2026-05-15')).toEqual({ taxYear: 2026, deadline: '2026-05-15', isOpen: true });
  });

  it('is over the day after', () => {
    expect(seasonOf(2026, '2026-05-16').isOpen).toBe(false);
  });

  it('comes back next year', () => {
    expect(nextSeason('2026-12-24')).toEqual({ taxYear: 2027, deadline: '2027-05-17', isOpen: true });
  });

  it('is this year until May 15', () => {
    expect(nextSeason('2027-02-01').taxYear).toBe(2027);
  });
});
