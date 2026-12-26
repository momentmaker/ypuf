import { describe, expect, it } from 'vitest';
import { ApiError } from '../../src/client/api.ts';
import { isSaved, startRules, toRules } from '../../src/client/house-rules.ts';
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
    ['less than a billion', { limit: '2000000000' }],
  ])('needs to say %s', (_, missing) => {
    const typed = { ...startRules(SOME), ...missing };
    expect(() => toRules(typed, SOME)).toThrow(ApiError);
  });

  it.each([
    ['the limit is written another way', { limit: '250' }],
    ['there is a space after the notes', { notes: 'Nobody comes before 9. ' }],
  ])('is saved already when only %s', (_, typed) => {
    expect(isSaved({ ...startRules(SOME), ...typed }, SOME)).toBe(true);
  });

  it('is saved already when a limit changed that isn’t used', () => {
    expect(isSaved({ ...startRules(NONE), limit: '900' }, NONE)).toBe(true);
  });

  it.each([
    ['another limit', { limit: '300' }],
    ['a limit that makes no sense yet', { limit: '2x' }],
    ['a limit with far too many digits', { limit: '2000000000' }],
    ['somebody else', { vendorIds: ['w'] }],
    ['no notes', { notes: '' }],
  ])('has something to save with %s', (_, typed) => {
    expect(isSaved({ ...startRules(SOME), ...typed }, SOME)).toBe(false);
  });

  it('is off when everyone it named is gone', () => {
    const { books } = startRules({ ...SOME, repairs: { limit: '250.00', vendors: [] } });
    expect(books).toBe(false);
  });
});
