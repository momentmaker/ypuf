import { describe, expect, it } from 'vitest';
import {
  deadlinesOf,
  type LeaseDates,
  lateFeeAllowedFrom,
  reasonableLateFeeCents,
  STATE_RULES,
  type StateRules,
} from '../src/shared/state-rules.ts';

const TODAY = '2026-12-23';
const TEXAS = STATE_RULES.TX as StateRules;

const lease = (overrides: Partial<LeaseDates> = {}): LeaseDates => ({
  state: 'TX',
  startsOn: '2026-01-01',
  endsOn: '2027-12-31',
  isRenewal: false,
  isRenewed: false,
  rekeyedOn: '2026-01-02',
  movedOutOn: null,
  depositCents: 185_000,
  depositSettledOn: null,
  notice: null,
  enteredOn: '2026-01-01',
  ...overrides,
});

const dates = (overrides: Partial<LeaseDates>) =>
  deadlinesOf(lease(overrides), TODAY).map(({ kind, due }) => [kind, due]);

describe('deadlines in Texas', () => {
  it('are none in the middle of a lease', () => {
    expect(dates({})).toEqual([]);
  });

  it('give 30 days after the move-out to settle the deposit', () => {
    expect(dates({ movedOutOn: '2026-12-05' })).toEqual([['deposit', '2027-01-04']]);
  });

  it('are over once the deposit is settled, or when there was none', () => {
    expect(dates({ movedOutOn: '2026-12-05', depositSettledOn: '2026-12-20' })).toEqual([]);
    expect(dates({ movedOutOn: '2026-12-05', depositCents: 0 })).toEqual([]);
  });

  it('give 7 days to rekey for a new tenant', () => {
    const newTenant = { startsOn: '2026-12-20', enteredOn: '2026-12-10', rekeyedOn: null };
    expect(dates(newTenant)).toEqual([['rekey', '2026-12-27']]);
  });

  it('still remind an owner who is late to rekey', () => {
    const late = { startsOn: '2026-12-10', enteredOn: '2026-12-10', rekeyedOn: null };
    expect(dates(late)).toEqual([['rekey', '2026-12-17']]);
  });

  it('do not ask to rekey for a renewal, or for a lease from before ypuf', () => {
    expect(
      dates({ startsOn: '2026-12-20', enteredOn: '2026-12-10', rekeyedOn: null, isRenewal: true }),
    ).toEqual([]);
    expect(dates({ startsOn: '2024-05-01', enteredOn: '2026-12-10', rekeyedOn: null })).toEqual([]);
  });
});

describe('the end of a lease', () => {
  it('comes up 90 days ahead, in every state', () => {
    expect(dates({ endsOn: '2027-03-23' })).toEqual([['lease_end', '2027-03-23']]);
    expect(dates({ endsOn: '2027-03-24' })).toEqual([]);
    expect(dates({ endsOn: '2027-01-31', state: 'OH' })).toEqual([['lease_end', '2027-01-31']]);
  });

  it('is settled by a renewal, a move-out, or going month to month', () => {
    expect(dates({ endsOn: '2027-01-31', isRenewed: true })).toEqual([]);
    expect(dates({ endsOn: '2027-01-31', movedOutOn: '2026-12-20', depositCents: 0 })).toEqual([]);
    expect(dates({ endsOn: null })).toEqual([]);
  });
});

describe('late fees in Texas', () => {
  it('need two full days after the due date', () => {
    expect(lateFeeAllowedFrom(TEXAS, '2026-12-01')).toBe('2026-12-04');
  });

  it('are reasonable up to 12% in a small building and 10% in a bigger one', () => {
    expect(reasonableLateFeeCents(TEXAS, 185_000, 0)).toBe(22_200);
    expect(reasonableLateFeeCents(TEXAS, 185_000, 4)).toBe(22_200);
    expect(reasonableLateFeeCents(TEXAS, 185_000, 5)).toBe(18_500);
  });
});
