import { describe, expect, it } from 'vitest';
import { type Offer, worthLoading } from '../../scripts/counties/newest.ts';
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
