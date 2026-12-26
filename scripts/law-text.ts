export interface Section {
  heading: string;
  /** Its paragraphs, and then the history of its changes. */
  lines: string[];
}

/** By their number, such as "92.019". */
export type Sections = Map<string, Section>;

export interface Change {
  number: string;
  heading: string;
  kind: 'changed' | 'new' | 'gone';
  /** Each line starts with "- ", "+ ", or two spaces. */
  diff: string[];
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

const withoutCodes = (html: string): string =>
  html.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (whole, decimal, hex, name) => {
    if (decimal || hex) return String.fromCodePoint(decimal ? Number(decimal) : Number.parseInt(hex, 16));
    return NAMED[name.toLowerCase()] ?? whole;
  });

const paragraphsIn = (html: string): string[] =>
  html
    .replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, '')
    // A line break in the file means nothing. A new paragraph does.
    .replace(/\s+/g, ' ')
    .split(/<\/?(?:p|br|div|pre|table|tr)\b[^>]*>/i)
    .map((part) =>
      withoutCodes(part.replace(/<[^>]+>/g, ''))
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter((part) => part !== '');

/** Such as "Sec. 92.019. LATE PAYMENT OF RENT; FEES. (a) A landlord may not…". */
const START = /^Sec\. (\d+\.\d+[A-Z]?)\. ([^a-z]*?\.)(?: (.*))?$/;
/** What every section starts with, also one that `START` doesn't know how to take apart. */
const LOOKS_LIKE_START = /^Sec\. \d+\.\d+/;
const OUTSIDE = /^(SUBCHAPTER|CHAPTER|TITLE|SUBTITLE) /;
/** Stands before the section that it's about. A note about a subsection is inside, next to it. */
const NOTE = /^(Text of section|For text of section|For expiration of this section)\b/;

/** The sections of a chapter, the way the Texas legislature publishes it. */
export function sectionsIn(html: string): Sections {
  const sections: Sections = new Map();
  let current: Section | null = null;
  let notes: string[] = [];
  for (const line of paragraphsIn(html)) {
    const [, number, heading = '', words] = START.exec(line) ?? [];
    if (number !== undefined) {
      const known = sections.get(number);
      current = known ?? { heading, lines: [] };
      const otherHeading = known && known.heading !== heading ? [heading] : [];
      current.lines.push(...notes, ...otherHeading, ...(words ? [words] : []));
      notes = [];
      sections.set(number, current);
    } else if (LOOKS_LIKE_START.test(line)) {
      throw new Error(`This section doesn't look like the others: ${line.slice(0, 80)}`);
    } else if (NOTE.test(line)) notes.push(line);
    else if (OUTSIDE.test(line)) current = null;
    else current?.lines.push(line);
  }
  return sections;
}

/** A plain file that people can read, and that shows what changed in git. */
export const writeSections = (sections: Sections): string =>
  [...sections]
    .map(([number, { heading, lines }]) => `# ${number} ${heading}\n${lines.join('\n')}\n`)
    .join('\n');

export function readSections(file: string): Sections {
  const sections: Sections = new Map();
  let current: Section | null = null;
  for (const line of file.split('\n')) {
    const [, number, heading = ''] = /^# (\S+) (.*)$/.exec(line) ?? [];
    if (number !== undefined) {
      current = { heading, lines: [] };
      sections.set(number, current);
    } else if (line !== '') current?.lines.push(line);
  }
  return sections;
}

/** The longest run of lines that both have, in order, stays. The rest went or came. */
function diffOf(before: readonly string[], after: readonly string[]): string[] {
  const common = Array.from({ length: before.length + 1 }, () => new Array<number>(after.length + 1).fill(0));
  const at = (i: number, j: number): number => common[i]?.[j] ?? 0;
  for (let i = before.length - 1; i >= 0; i -= 1) {
    for (let j = after.length - 1; j >= 0; j -= 1) {
      const row = common[i];
      if (row) row[j] = before[i] === after[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
    }
  }
  const diff: string[] = [];
  let [i, j] = [0, 0];
  while (i < before.length || j < after.length) {
    if (i < before.length && j < after.length && before[i] === after[j]) {
      diff.push(`  ${before[i]}`);
      i += 1;
      j += 1;
    } else if (j >= after.length || (i < before.length && at(i + 1, j) >= at(i, j + 1))) {
      diff.push(`- ${before[i]}`);
      i += 1;
    } else {
      diff.push(`+ ${after[j]}`);
      j += 1;
    }
  }
  return diff;
}

const byNumber = (a: Change, b: Change) => a.number.localeCompare(b.number, 'en');

export function changesIn(before: Sections, after: Sections): Change[] {
  const numbers = new Set([...before.keys(), ...after.keys()]);
  const changes = [...numbers].flatMap((number): Change[] => {
    const [old, now] = [before.get(number), after.get(number)];
    const linesOf = (one: Section | undefined) => (one ? [one.heading, ...one.lines] : []);
    const diff = diffOf(linesOf(old), linesOf(now));
    if (diff.every((line) => line.startsWith('  '))) return [];
    return [
      {
        number,
        heading: (now ?? old)?.heading ?? '',
        kind: !old ? 'new' : now ? 'changed' : 'gone',
        diff,
      },
    ];
  });
  return changes.sort(byNumber);
}

export interface ChangeInCode extends Change {
  /** Such as "Property Code". */
  name: string;
  /** Of the chapter. */
  url: string;
  /** The files that name this section. */
  usedIn: string[];
}

export interface NewVersion {
  cite: string;
  url: string;
  from: string;
  /** Such as "on 2027-02-01". */
  to: string;
  usedIn: string[];
}

/** Lines around a change that say what it's about. */
const CONTEXT = 2;

/** What changed, and the lines next to it. A long section says the same as before for pages. */
function inShort(diff: readonly string[]): string[] {
  const isChange = (line: string | undefined) => line !== undefined && !line.startsWith('  ');
  const isNear = diff.map((_, i) => diff.slice(Math.max(0, i - CONTEXT), i + CONTEXT + 1).some(isChange));
  return diff.flatMap((line, i) => {
    if (isNear[i]) return [line];
    return i === 0 || isNear[i - 1] ? ['  …'] : [];
  });
}

const KINDS: Record<Change['kind'], string> = { changed: 'changed', new: 'is new', gone: 'is gone' };
const filesIn = (files: string[]): string => files.map((file) => `\`${file}\``).join(', ');

function partFor({ name, url, number, heading, kind, diff, usedIn }: ChangeInCode): string {
  return [
    `### [${name} ${number}](${url}#${number}): ${heading}`,
    `It ${KINDS[kind]}. Used in ${filesIn(usedIn)}.`,
    `\`\`\`diff\n${inShort(diff).join('\n')}\n\`\`\``,
  ].join('\n\n');
}

/** The first PDF on EPA's page is the booklet in English, page by page. Null when there is none. */
export const bookletIn = (page: string): string | null =>
  /href="[^"]*\/(protectyourfamily_pamphlet_\d{4}\w*\.pdf)"/.exec(page)?.[1] ?? null;

/** What to look at first is first: the wording of what ypuf relies on, and then a list of the rest. */
export function issueFor(
  changes: readonly ChangeInCode[],
  versions: readonly NewVersion[],
  longest = Number.POSITIVE_INFINITY,
): string {
  const [used, others] = [
    changes.filter(({ usedIn }) => usedIn.length > 0),
    changes.filter(({ usedIn }) => usedIn.length === 0),
  ];
  const parts = [
    'The official text isn’t the one that ypuf’s papers and dates were checked against. Read what is new, fix what relies on it, then run `pnpm laws save` and set `PAPERS_CHECKED_ON`.',
    ...versions.map(
      ({ cite, url, from, to, usedIn }) =>
        `### [${cite}](${url}) changed ${to}\n\nWe read the version of ${from}. Used in ${filesIn(usedIn)}.`,
    ),
    ...used.map(partFor),
    ...(others.length === 0
      ? []
      : [
          [
            '### Nothing in ypuf names these',
            ...others.map(
              ({ name, url, number, heading, kind }) =>
                `- [${name} ${number}](${url}#${number}) ${KINDS[kind]}: ${heading}`,
            ),
          ].join('\n'),
        ]),
  ];
  let issue = '';
  for (const part of parts) {
    if (issue.length + part.length > longest)
      return `${issue}\n\nThere is more. \`pnpm laws check\` has all of it.`;
    issue += issue === '' ? part : `\n\n${part}`;
  }
  return issue;
}
