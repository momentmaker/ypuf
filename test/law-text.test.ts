import { describe, expect, it } from 'vitest';
import {
  bookletIn,
  changesIn,
  issueFor,
  readSections,
  type Sections,
  sectionsIn,
  writeSections,
} from '../scripts/law-text.ts';

const line = (text: string) => `<p style="text-indent:7ex;" class="left">${text}</p>`;
const LATE_FEES = [
  '<p class="left"><a name="92.019"></a><a name="115461.108231"></a></p>',
  line(
    '<a target="_blank" href="https://statutes.capitol.texas.gov/Docs/PR/htm/PR.92.htm#92.019" style="font-weight:bold;">Sec. 92.019.  LATE PAYMENT OF RENT; FEES.</a>  (a)  A landlord may not collect a late fee unless the tenant&#39;s rent has remained unpaid two full days.',
  ),
  line('(b)&nbsp; It includes a daily fee.'),
  line('Added by Acts 2007, 80th Leg., R.S., Ch. 917, Sec. 1.'),
].join('\n');
const chapter = (
  ...parts: string[]
) => `<html><head><title>PROPERTY CODE</title><style>p{}</style></head><body>
  ${line('PROPERTY CODE')}${line('SUBCHAPTER A. GENERAL PROVISIONS')}${parts.join('\n')}</body></html>`;

describe('the text of a chapter', () => {
  it('has each section with its heading, its words, and its history', () => {
    expect(sectionsIn(chapter(LATE_FEES))).toEqual(
      new Map([
        [
          '92.019',
          {
            heading: 'LATE PAYMENT OF RENT; FEES.',
            lines: [
              "(a) A landlord may not collect a late fee unless the tenant's rent has remained unpaid two full days.",
              '(b) It includes a daily fee.',
              'Added by Acts 2007, 80th Leg., R.S., Ch. 917, Sec. 1.',
            ],
          },
        ],
      ]),
    );
  });

  it('ends a section at the next subchapter', () => {
    const next = line('SUBCHAPTER B. REPAIR OR CLOSING OF LEASEHOLD');
    expect(sectionsIn(chapter(LATE_FEES, next)).get('92.019')?.lines).toHaveLength(3);
  });

  it('keeps both when a section has a new version that isn’t in force yet, with the note that says so', () => {
    const later = [
      line('Text of section effective on January 01, 2027'),
      line('Sec. 92.019.  LATE FEES.  (a)  Three full days.'),
    ];
    expect(
      sectionsIn(chapter(LATE_FEES, ...later))
        .get('92.019')
        ?.lines.slice(-3),
    ).toEqual(['Text of section effective on January 01, 2027', 'LATE FEES.', '(a) Three full days.']);
  });

  it('leaves a note about a subsection where it stands', () => {
    const inside = line('Text of subsection as added by Acts 2025, 89th Leg., R.S., Ch. 338');
    const next = line('Sec. 92.020.  EMERGENCY PHONE NUMBER.  (a)  A landlord has one.');
    const sections = sectionsIn(chapter(LATE_FEES, inside, next));
    expect([sections.get('92.019')?.lines.at(-1), sections.get('92.020')?.lines]).toEqual([
      'Text of subsection as added by Acts 2025, 89th Leg., R.S., Ch. 338',
      ['(a) A landlord has one.'],
    ]);
  });

  it('keeps the heading of the second version, too', () => {
    const later = line('Sec. 92.019.  LATE FEES.  (a)  Three full days.');
    expect(sectionsIn(chapter(LATE_FEES, later)).get('92.019')?.lines.slice(-2)).toEqual([
      'LATE FEES.',
      '(a) Three full days.',
    ]);
  });

  it('isn’t guessed at when a section looks different from all the others', () => {
    const odd = chapter(LATE_FEES, line('Sec. 92.027. Notice of fees (a) A landlord'));
    expect(() => sectionsIn(odd)).toThrow('Sec. 92.027. Notice of fees');
  });

  it('comes back the same from a file', () => {
    const sections = sectionsIn(chapter(LATE_FEES));
    expect(readSections(writeSections(sections))).toEqual(sections);
  });
});

describe('what changed in a law', () => {
  const section = (...lines: string[]) => ({ heading: 'LATE FEES.', lines });
  const before: Sections = new Map([
    ['92.019', section('(a) Two full days.', '(b) A daily fee.')],
    ['92.020', section('(a) Emergency phone.')],
  ]);

  it('is nothing when every word is the same', () => {
    expect(changesIn(before, new Map(before))).toEqual([]);
  });

  it('is the lines that went and the ones that came', () => {
    const after = new Map(before).set('92.019', section('(a) Three full days.', '(b) A daily fee.'));
    expect(changesIn(before, after)).toEqual([
      {
        number: '92.019',
        heading: 'LATE FEES.',
        kind: 'changed',
        diff: ['  LATE FEES.', '- (a) Two full days.', '+ (a) Three full days.', '  (b) A daily fee.'],
      },
    ]);
  });

  it('can be only the heading', () => {
    const after = new Map(before).set('92.020', { heading: 'PHONE.', lines: ['(a) Emergency phone.'] });
    expect(changesIn(before, after)[0]?.diff).toEqual(['- LATE FEES.', '+ PHONE.', '  (a) Emergency phone.']);
  });

  it('is also a section that is new, or gone', () => {
    const after: Sections = new Map([
      ['92.019', section('(a) Two full days.', '(b) A daily fee.')],
      ['92.0201', section('(a) Notice about mold.')],
    ]);
    expect(changesIn(before, after).map(({ number, kind }) => [number, kind])).toEqual([
      ['92.020', 'gone'],
      ['92.0201', 'new'],
    ]);
  });
});

describe('the issue about it', () => {
  const change = {
    number: '92.019',
    heading: 'LATE FEES.',
    kind: 'changed' as const,
    diff: ['- (a) Two full days.', '+ (a) Three full days.'],
  };
  const chapterOf = { name: 'Property Code', url: 'https://example.com/PR.92.htm' };

  it('shows the wording, and which files rely on it', () => {
    const issue = issueFor([{ ...change, ...chapterOf, usedIn: ['src/shared/state-rules.ts'] }], []);
    expect(issue).toContain('### [Property Code 92.019](https://example.com/PR.92.htm#92.019): LATE FEES.');
    expect(issue).toContain('Used in `src/shared/state-rules.ts`');
    expect(issue).toContain('```diff\n- (a) Two full days.\n+ (a) Three full days.\n```');
  });

  it('shows a change at the end of a long section, and only the words around it', () => {
    const same = Array.from({ length: 90 }, (_, i) => `  (${i}) ${'the same words '.repeat(12)}`);
    const diff = [...same, '- (z) Two days.', '+ (z) Three days.'];
    const issue = issueFor([{ ...change, ...chapterOf, diff, usedIn: ['a.ts'] }], []);
    expect([issue.includes('+ (z) Three days.'), issue.includes('(89) '), issue.includes('(3) ')]).toEqual([
      true,
      true,
      false,
    ]);
  });

  it('only lists what no paper relies on', () => {
    const issue = issueFor([{ ...change, ...chapterOf, usedIn: [] }], []);
    expect(issue).toContain(
      '- [Property Code 92.019](https://example.com/PR.92.htm#92.019) changed: LATE FEES.',
    );
    expect(issue).not.toContain('```diff');
  });

  it('says when a federal rule has a new version', () => {
    const rule = {
      cite: '40 CFR 745.113',
      url: 'https://example.com/745.113',
      from: '2024-11-12',
      to: 'on 2027-02-01',
    };
    expect(issueFor([], [{ ...rule, usedIn: ['src/shared/papers/lease.ts'] }])).toContain(
      '[40 CFR 745.113](https://example.com/745.113) changed on 2027-02-01',
    );
  });

  it('knows EPA’s booklet by the first PDF in English on its page', () => {
    const page = [
      '<a href="/system/files/documents/2027-03/protectyourfamily_pamphlet_2027.pdf">Portrait Layout</a>',
      '<a href="/system/files/documents/2027-03/protectyourfamily_pamphletsupplement_2027.pdf">Supplement</a>',
    ];
    expect([bookletIn(page.join('\n')), bookletIn(page[1] ?? '')]).toEqual([
      'protectyourfamily_pamphlet_2027.pdf',
      null,
    ]);
  });

  it('fits into one issue, however much a session changes', () => {
    const many = Array.from({ length: 300 }, () => ({
      ...change,
      ...chapterOf,
      diff: ['x'.repeat(900)],
      usedIn: ['a.ts'],
    }));
    expect(issueFor(many, [], 60_000).length).toBeLessThan(65_000);
  });

  it('has all of it when nobody asks for less', () => {
    const many = Array.from({ length: 300 }, () => ({ ...change, ...chapterOf, usedIn: ['a.ts'] }));
    expect(issueFor(many, []).match(/^### /gm)).toHaveLength(300);
  });
});
