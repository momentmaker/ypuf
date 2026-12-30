import { describe, expect, it } from 'vitest';
import {
  contactLink,
  needsOwner,
  nextStep,
  phoneLink,
  progressOf,
  rangeWords,
  toldWords,
  verdictWords,
  wayThere,
} from '../../src/client/repairs.ts';
import type { Repair } from '../../src/shared/repairs.ts';

const TODAY = '2026-12-23';

const repair = (fields: Partial<Repair> = {}) => ({
  status: 'new' as const,
  urgency: 'normal' as const,
  isUnseen: false,
  scheduledOn: null,
  doneOn: null,
  vendor: null,
  ...fields,
});

describe('needsOwner', () => {
  it.each([
    ['a report nobody has seen', { isUnseen: true }, true],
    ['an urgent one with nobody coming', { urgency: 'urgent' }, true],
    ['an urgent one with a day set', { urgency: 'urgent', status: 'scheduled' }, false],
    ['an ordinary one', {}, false],
    ['a finished one', { urgency: 'urgent', status: 'done' }, false],
  ] as const)('for %s', (_, fields, expected) => {
    expect(needsOwner(repair(fields))).toBe(expected);
  });
});

describe('progressOf', () => {
  it.each([
    [{}, 'Not scheduled yet'],
    [{ urgency: 'urgent' }, 'Nobody is coming yet'],
    [{ scheduledOn: '2026-12-28', vendor: 'Night Owl Plumbing' }, 'Night Owl Plumbing comes Dec 28'],
    [{ scheduledOn: TODAY }, 'Someone comes today'],
    [{ scheduledOn: '2026-12-20', doneOn: '2026-12-21' }, 'Fixed Dec 21'],
  ] as const)('says where %j stands', (fields, words) => {
    expect(progressOf(repair(fields), TODAY)).toEqual({ words, isLate: false });
  });

  it('points out a visit that should have happened', () => {
    expect(progressOf(repair({ scheduledOn: '2026-12-20' }), TODAY)).toEqual({
      words: 'Someone was due Dec 20',
      isLate: true,
    });
  });
});

describe('the way to a repair', () => {
  it.each([
    ['is empty while nobody is coming', null, null],
    ['starts two weeks before', '2027-01-06', 0],
    ['starts there for anything later', '2027-03-01', 0],
    ['is half behind them a week before', '2026-12-30', 0.5],
    ['ends at the door on the day', TODAY, 1],
    ['ends at the door when the day has gone by', '2026-12-20', 1],
  ])('%s', (_, scheduledOn, way) => {
    expect(wayThere({ scheduledOn }, TODAY)).toBe(way);
  });
});

describe('contactLink', () => {
  it.each([
    ['dana@example.com', 'mailto:dana@example.com'],
    ['(512) 555-0142', 'tel:5125550142'],
    ['+1 512.555.0142', 'tel:+15125550142'],
  ])('makes %s something to tap', (contact, link) => {
    expect(contactLink(contact)).toBe(link);
  });

  it.each([
    'javascript:alert(1)',
    'https://evil.example',
    'dana@example.com?bcc=everyone@evil.example',
    'dana@example.com,other@evil.example',
    'the blue door, knock twice',
    '911',
  ])('leaves %s as plain words', (contact) => {
    expect(contactLink(contact)).toBeNull();
  });
});

describe('phoneLink', () => {
  it('keeps short numbers the owner wrote', () => {
    expect(phoneLink('3-1-1')).toBe('tel:311');
  });
});

describe('price words', () => {
  const range = { low: '1600.00', typical: '1800.00', high: '2000.00' };

  it('leaves out cents nobody needs', () => {
    expect(rangeWords(range)).toBe('$1,600 to $2,000');
  });

  it('gives one amount when everyone paid about the same', () => {
    expect(rangeWords({ low: '90.00', typical: '90.00', high: '90.00' })).toBe('about $90');
  });

  it('says what to do about a high quote', () => {
    expect(verdictWords('high', range)).toBe(
      'That’s high. Most landlords around there paid $1,600 to $2,000. Get another quote.',
    );
  });
});

describe('the one thing to do about a repair', () => {
  const about = (fields: Partial<Repair>) =>
    nextStep({ status: 'new', isUnseen: false, scheduledOn: null, ...fields } as Repair, TODAY);

  it.each<[string | null, Partial<Repair>]>([
    ['see', { isUnseen: true }],
    ['see', { isUnseen: true, scheduledOn: TODAY }],
    ['visit', {}],
    ['done', { scheduledOn: TODAY }],
    ['done', { scheduledOn: '2026-12-20' }],
    // Somebody comes, so there is nothing to do until then.
    [null, { scheduledOn: '2026-12-28' }],
    [null, { status: 'done' }],
  ])('is %s for %o', (step, fields) => {
    expect(about(fields)).toBe(step);
  });
});

describe('who told the owner about a repair', () => {
  const words = (fields: Partial<Repair>) =>
    toldWords({ reportedBy: null, isFromSticker: false, unit: null, ...fields } as Repair);

  it.each<[string, Partial<Repair>]>([
    ['Priya told you', { reportedBy: 'Priya', isFromSticker: true }],
    ['Somebody scanned the sticker', { isFromSticker: true }],
    ['On your list', {}],
  ])('is “%s”', (said, fields) => {
    expect(words(fields)).toBe(said);
  });
});
