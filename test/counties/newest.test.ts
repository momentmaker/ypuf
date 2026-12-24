import { describe, expect, it } from 'vitest';
import { type Offer, worthLoading } from '../../scripts/counties/newest.ts';
import type { Parcel } from '../../scripts/counties/parcel.ts';
import {
  type KnownHome,
  type LoadedHome,
  whyNotTheSameHomes,
  withLastYear,
} from '../../scripts/counties/same-homes.ts';
import { readExports } from '../../scripts/counties/travis.ts';

const certified = (taxYear: number): Offer => ({ taxYear, stage: 'certified' });
const preliminary = (taxYear: number): Offer => ({ taxYear, stage: 'preliminary' });

describe('which county values are worth loading', () => {
  it.each<[string, Offer[], Offer | null, string, Offer | null]>([
    ['the final values, when there is nothing yet', [certified(2026)], null, '2026-12-24', certified(2026)],
    ['nothing, when it has them already', [certified(2026)], certified(2026), '2026-12-24', null],
    [
      'the final values over the spring ones of the same year',
      [certified(2026), preliminary(2026)],
      preliminary(2026),
      '2026-08-03',
      certified(2026),
    ],
    [
      'no spring values before the notices go out',
      [certified(2026), preliminary(2027)],
      certified(2026),
      '2027-04-14',
      null,
    ],
    [
      'the spring values once the notices are out',
      [certified(2026), preliminary(2027)],
      certified(2026),
      '2027-04-15',
      preliminary(2027),
    ],
    [
      'the final values, while next year’s spring ones are already there',
      [preliminary(2027), certified(2026)],
      null,
      '2026-12-24',
      certified(2026),
    ],
    [
      'no spring values that are older than the notices, however late it is',
      [{ ...preliminary(2027), asOf: '2027-03-12' }],
      certified(2026),
      '2027-04-20',
      null,
    ],
    [
      'spring values from the month of the notices',
      [{ ...preliminary(2027), asOf: '2027-04-10' }],
      certified(2026),
      '2027-04-20',
      { ...preliminary(2027), asOf: '2027-04-10' },
    ],
    ['nothing older than what it has', [certified(2025)], certified(2026), '2026-12-24', null],
  ])('is %s', (_what, offers, loaded, today, expected) => {
    expect(worthLoading(offers, loaded, today)).toEqual(expected);
  });
});

const PAGE = 'https://traviscad.org/publicinformation';
const link = (text: string, file: string) =>
  `<li><a class="x" href="https://traviscad.org/wp-content/largefiles/${file}" target="_blank">${text}</a></li>`;

/** The words are the district's own, from 2024, 2025, and 2026. */
const SPRING_2026 = [
  link('Export Layouts', 'Website_Legacy8.0.32-AppraisalExportLayout.zip'),
  link(
    '2026 Preliminary <b>Appraisal Roll</b> Export',
    '2026%20Preliminary%20Appraisal%20Export%20Supp%200_04292026.zip',
  ),
  link('2026 Preliminary Special Export (JSON)', '2026%20Special%20export%20Supp%200%2004292026.zip'),
  link('2025 Certified Export (July)', '2025%20Certified%20Appraisal%20Export%20Supp%200_07202025.zip'),
  link('2025 Supplemental Appraisal Roll export', 'travis_SUPP%20329_2025_WEBSITE%20EXPORT_Renamed.zip'),
  link('2025 EARS Submission', '227EARS090425.zip'),
].join('\n');

describe('what the Travis district’s page offers', () => {
  it('finds the spring and the final values, and nothing else', () => {
    expect(readExports(SPRING_2026, PAGE)).toEqual([
      {
        taxYear: 2026,
        stage: 'preliminary',
        url: 'https://traviscad.org/wp-content/largefiles/2026%20Preliminary%20Appraisal%20Export%20Supp%200_04292026.zip',
      },
      {
        taxYear: 2025,
        stage: 'certified',
        url: 'https://traviscad.org/wp-content/largefiles/2025%20Certified%20Appraisal%20Export%20Supp%200_07202025.zip',
      },
    ]);
  });

  it('knows the other name the final values have had', () => {
    const page = link('2026 Certified Appraisal Export (July)', '2026.zip');
    expect(readExports(page, PAGE)).toMatchObject([{ taxYear: 2026, stage: 'certified' }]);
  });

  it('stops when the page has changed', () => {
    expect(() => readExports('<p>We moved.</p>', PAGE)).toThrow(/names of its files/);
  });

  it('never follows a link to another site', () => {
    const elsewhere = '<a href="https://example.com/2026.zip">2026 Certified Appraisal Export (July)</a>';
    expect(() => readExports(elsewhere, PAGE)).toThrow(/names of its files/);
  });
});

describe('whether a file still describes the same homes', () => {
  const home = (i: number, changes: Partial<KnownHome> = {}): KnownHome => ({
    account: `R${i}`,
    address: `${i} MADEUP LN`,
    livingArea: 1500 + i,
    marketValue: 400_000,
    ...changes,
  });
  const LAST_YEAR = Array.from({ length: 100 }, (_, i) => home(i));
  const problemWith = (now: KnownHome[]) => whyNotTheSameHomes(LAST_YEAR, now);

  it('is fine when a few were sold, split, or built on, and all of them went up', () => {
    const now = LAST_YEAR.slice(3).map((one, i) => ({
      ...one,
      marketValue: 440_000,
      livingArea: i < 5 ? one.livingArea + 300 : one.livingArea,
    }));
    expect(problemWith(now)).toBeNull();
  });

  it.each<[string, KnownHome[]]>([
    ['most of them are gone', LAST_YEAR.slice(60)],
    ['the addresses are somewhere else in the file', LAST_YEAR.map((one) => ({ ...one, address: 'AUSTIN' }))],
    ['the sizes are somewhere else', LAST_YEAR.map((one) => ({ ...one, livingArea: 12 }))],
    ['the values are ten times too high', LAST_YEAR.map((one) => ({ ...one, marketValue: 4_000_000 }))],
  ])('says so when %s', (_what, now) => {
    expect(problemWith(now)).not.toBeNull();
  });

  it('can’t say anything before the first load', () => {
    expect(whyNotTheSameHomes([], LAST_YEAR)).toBeNull();
  });
});

describe('last year’s value', () => {
  const parcel = (account: string, lastYearValue: number | null = null) =>
    ({ account, lastYearValue }) as Parcel;
  const known = (account: string, marketValue: number, lastYearValue: number | null = null): LoadedHome => ({
    taxYear: 2026,
    account,
    address: '',
    livingArea: 0,
    marketValue,
    lastYearValue,
  });
  const valuesFrom = (before: Offer, homes: LoadedHome[], now: Parcel[], roll = preliminary(2027)) =>
    withLastYear(now, roll, {
      roll: before,
      homes: homes.map((home) => ({ ...home, taxYear: before.taxYear })),
    }).map(({ lastYearValue }) => lastYearValue);

  it('is the final value that was loaded for the year before', () => {
    expect(valuesFrom(certified(2026), [known('R1', 400_000)], [parcel('R1'), parcel('R2')])).toEqual([
      400_000,
      null,
    ]);
  });

  it('is what the district says, when it says so', () => {
    expect(valuesFrom(certified(2026), [known('R1', 400_000)], [parcel('R1', 390_000)])).toEqual([390_000]);
  });

  it('stays when the final values of the same year come in', () => {
    const spring = [known('R1', 440_000, 400_000)];
    expect(valuesFrom(preliminary(2027), spring, [parcel('R1')], certified(2027))).toEqual([400_000]);
  });

  it('survives a load that stopped partway, with some homes from each year', () => {
    const homes = [known('R1', 400_000), { ...known('R2', 550_000, 500_000), taxYear: 2027 }];
    const now = withLastYear([parcel('R1'), parcel('R2')], preliminary(2027), { roll: null, homes });
    expect(now.map(({ lastYearValue }) => lastYearValue)).toEqual([400_000, 500_000]);
  });

  it('is unknown when what was loaded is older than that, or never became final', () => {
    const homes = [known('R1', 400_000)];
    expect([
      valuesFrom(certified(2025), homes, [parcel('R1')]),
      valuesFrom(preliminary(2026), homes, [parcel('R1')]),
    ]).toEqual([[null], [null]]);
  });
});
