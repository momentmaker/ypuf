import { describe, expect, it } from 'vitest';
import { startRules, toRules } from '../../src/client/house-rules.ts';
import type { HouseRules } from '../../src/shared/house-rules.ts';

const NONE: HouseRules = {
  clusterId: 'c',
  reminderDays: null,
  repairs: null,
  tellsOfVisits: false,
  warnsOfFreeze: false,
  notes: null,
  updatedAt: null,
};
const SOME: HouseRules = {
  clusterId: 'c',
  reminderDays: 5,
  repairs: { limit: '250.00', vendors: [{ id: 'v', name: 'Bluebonnet Plumbing' }] },
  tellsOfVisits: true,
  warnsOfFreeze: true,
  notes: 'Nobody comes before 9.',
  updatedAt: '2026-12-24T12:00:00.000Z',
};

describe('house rules as they are typed', () => {
  it('stay the same when nothing is touched', () => {
    expect(toRules(startRules(SOME))).toEqual({
      reminderDays: 5,
      repairs: { limit: '250.00', vendorIds: ['v'] },
      tellsOfVisits: true,
      warnsOfFreeze: true,
      notes: 'Nobody comes before 9.',
    });
  });

  it('allow nothing until something is ticked', () => {
    expect(toRules(startRules(NONE))).toEqual({
      reminderDays: null,
      repairs: null,
      tellsOfVisits: false,
      warnsOfFreeze: false,
      notes: null,
    });
  });

  it('start with usual numbers once something is ticked', () => {
    const typed = { ...startRules(NONE), reminds: true, books: true, vendorIds: ['v'] };
    expect(toRules(typed)).toMatchObject({ reminderDays: 3, repairs: { limit: '200.00' } });
  });

  it.each([
    ['who may come', { vendorIds: [] }],
    ['how much', { limit: 'a lot' }],
    ['more than nothing', { limit: '0' }],
  ])('need to say %s', (_, missing) => {
    const typed = { ...startRules(SOME), ...missing };
    expect(() => toRules(typed)).toThrow();
  });

  it('are off when everyone they named is gone', () => {
    const { books } = startRules({ ...SOME, repairs: { limit: '250.00', vendors: [] } });
    expect(books).toBe(false);
  });
});
