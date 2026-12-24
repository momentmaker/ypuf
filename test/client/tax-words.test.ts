import { describe, expect, it } from 'vitest';
import {
  momentName,
  needsFiling,
  protestWords,
  seasonWords,
  standingWords,
  verdictWords,
} from '../../src/client/tax-words.ts';
import type { PropertyTaxes, Protest, TaxCaseSummary } from '../../src/shared/taxes.ts';
import { HOME } from '../taxes/homes.ts';

const TODAY = '2026-05-01';

const CASE: TaxCaseSummary = {
  verdict: 'protest',
  home: HOME,
  buildingRate: 150,
  closeness: { sizePercent: 10, years: 5 },
  found: 12,
  opinion: 360_000,
  gapPercent: 10,
  savings: { ifTheyAgree: 800, usually: 696 },
  odds: null,
};
const PROTEST: Protest = {
  id: 'p1',
  clusterId: 'c1',
  propertyId: 'h1',
  taxYear: 2026,
  status: 'prepared',
  noticeDate: null,
  noticeValue: null,
  opinionValue: null,
  filedOn: null,
  hearingAt: null,
  resultValue: null,
  notes: null,
  createdAt: '2026-05-01T00:00:00.000Z',
  updatedAt: '2026-05-01T00:00:00.000Z',
};
const TAXES: PropertyTaxes<TaxCaseSummary> = {
  propertyId: 'h1',
  clusterId: 'c1',
  street: '4242 Madeup Ln',
  city: 'Austin',
  state: 'TX',
  zip: '78799',
  nickname: null,
  match: 'matched',
  choices: [],
  taxRate: 2,
  isUsualTaxRate: true,
  hasHomestead: false,
  roll: { county: 'travis', taxYear: 2026, stage: 'certified', asOf: '2026-04-20', loadedAt: '2026-04-21' },
  season: { taxYear: 2026, deadline: '2026-05-15', isOpen: true },
  case: CASE,
  protests: [],
};

describe('the verdict in words', () => {
  it.each([
    ['protest', 10, 'Worth protesting', 'Similar homes are valued 10% lower.'],
    ['fair', -4, 'Looks fair', 'Similar homes are valued the same or higher, so don’t protest over this.'],
    [
      'capped',
      8,
      'Already capped',
      'Similar homes are valued 8% lower, but a cap already keeps your tax below that.',
    ],
    ['unknown', null, 'Can’t tell', 'There aren’t enough homes like it to compare with.'],
  ] as const)('%s', (verdict, gapPercent, title, text) => {
    expect(verdictWords({ verdict, gapPercent, savings: null })).toEqual({ title, text });
  });

  it('says how little a small gap would save', () => {
    // #when
    const { text } = verdictWords({
      verdict: 'small',
      gapPercent: 1.2,
      savings: { ifTheyAgree: 96, usually: 0 },
    });
    // #then
    expect(text).toBe(
      'Similar homes are valued 1.2% lower. A protest would save about $96 a year, if they agree with all of it.',
    );
  });
});

describe('how far along a protest is', () => {
  it.each<[string, Partial<Protest>, string]>([
    ['waiting to be sent', {}, 'Ready to sign and send'],
    ['sent', { status: 'filed', filedOn: '2026-05-02' }, 'Filed May 2'],
    ['a hearing', { status: 'hearing', hearingAt: '2026-06-15T09:30' }, 'Hearing Jun 15 at 9:30 AM'],
    ['a new value', { status: 'decided', resultValue: '371000.00' }, 'Settled at $371,000'],
    ['given up', { status: 'dropped' }, 'You let this one go'],
  ])('%s', (_what, changes, words) => {
    expect(protestWords({ ...PROTEST, ...changes }, TODAY)).toBe(words);
  });

  it('shows the time on the letter, wherever the person is', () => {
    expect(momentName('2026-06-15T13:05', TODAY)).toBe('Jun 15 at 1:05 PM');
  });
});

describe('the light in the window', () => {
  it.each<[string, Partial<PropertyTaxes<TaxCaseSummary>>, boolean]>([
    ['is on when a protest is worth filing', {}, true],
    ['is on until the packet is sent', { protests: [PROTEST] }, true],
    ['is off once it is sent', { protests: [{ ...PROTEST, status: 'filed' }] }, false],
    ['is off when the value is fair', { case: { ...CASE, verdict: 'fair' } }, false],
    [
      'is off after the deadline',
      { season: { taxYear: 2026, deadline: '2026-05-15', isOpen: false } },
      false,
    ],
    ['is not about another year', { protests: [{ ...PROTEST, taxYear: 2025, status: 'filed' }] }, true],
  ])('%s', (_what, changes, isOn) => {
    expect(needsFiling({ ...TAXES, ...changes })).toBe(isOn);
  });
});

describe('where a property stands', () => {
  it('leads with the protest once there is one', () => {
    expect(standingWords({ ...TAXES, protests: [PROTEST] }, TODAY).title).toBe('Ready to sign and send');
  });

  it.each(['choose', 'not_found', 'not_covered', 'no_data'] as const)(
    'says what is missing when it is %s',
    (match) => {
      expect(standingWords({ ...TAXES, match, case: null }, TODAY).title).not.toBe('Worth protesting');
    },
  );
});

describe('the season in words', () => {
  const next = { taxYear: 2027, deadline: '2027-05-17', isOpen: true };

  it('gives the last day while there is time', () => {
    expect(seasonWords({ taxYear: 2026, deadline: '2026-05-15', isOpen: true }, next, TODAY)).toBe(
      'The last day to protest 2026 values is May 15.',
    );
  });

  it('says when to come back once it is over', () => {
    expect(seasonWords({ taxYear: 2026, deadline: '2026-05-15', isOpen: false }, next, '2026-12-24')).toBe(
      'The last day to protest 2026 values was May 15. New ones come in April, and the next deadline is May 17, 2027.',
    );
  });
});
