import { describe, expect, it } from 'vitest';
import { startRules, toRules } from '../../src/client/house-rules.ts';
import type { HouseRules } from '../../src/shared/house-rules.ts';

const NONE: HouseRules = {
  clusterId: 'c',
  reminderDays: null,
  repairs: null,
  tellsOfVisits: false,
  warnsOfFreeze: false,
  remindsSigners: true,
  notes: null,
  updatedAt: null,
};
const SOME: HouseRules = {
  clusterId: 'c',
  reminderDays: 5,
  repairs: { limit: '250.00', vendors: [{ id: 'v', name: 'Bluebonnet Plumbing' }] },
  tellsOfVisits: true,
  warnsOfFreeze: true,
  remindsSigners: false,
  notes: 'Nobody comes before 9.',
  updatedAt: '2026-12-24T12:00:00.000Z',
};

describe('what an AI may do, as it is typed', () => {
  it('stays the same when nothing is touched', () => {
    expect(toRules(startRules(SOME), SOME)).toEqual({
      clusterId: 'c',
      reminderDays: 5,
      repairs: { limit: '250.00', vendorIds: ['v'] },
      tellsOfVisits: true,
      warnsOfFreeze: true,
      remindsSigners: false,
      notes: 'Nobody comes before 9.',
    });
  });

  it('allows nothing until something is ticked', () => {
    expect(toRules(startRules(NONE), NONE)).toMatchObject({ repairs: null, notes: null });
  });

  it('starts with a usual limit once it is ticked', () => {
    const typed = { ...startRules(NONE), books: true, vendorIds: ['v'] };
    expect(toRules(typed, NONE)).toMatchObject({ repairs: { limit: '200.00' } });
  });

  it.each([
    ['who may come', { vendorIds: [] }],
    ['how much', { limit: 'a lot' }],
    ['more than nothing', { limit: '0' }],
  ])('needs to say %s', (_, missing) => {
    const typed = { ...startRules(SOME), ...missing };
    expect(() => toRules(typed, SOME)).toThrow();
  });

  it('is off when everyone it named is gone', () => {
    const { books } = startRules({ ...SOME, repairs: { limit: '250.00', vendors: [] } });
    expect(books).toBe(false);
  });
});
