import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { EPA_PAGE } from '../src/shared/lead.ts';
import {
  bookletIn,
  type ChangeInCode,
  changesIn,
  issueFor,
  type NewVersion,
  readSections,
  type Sections,
  sectionsIn,
  writeSections,
} from './law-text.ts';

const ROOT = join(import.meta.dirname, '..');
const KEPT = join(ROOT, 'laws');
const SOURCE = join(ROOT, 'src');

interface Chapter {
  /** The way the legislature's files are named, such as "PR" and "92". */
  code: string;
  chapter: string;
  name: string;
  /** Leave out for all of them, where a new one could matter to every landlord. */
  only?: string[];
  /** Files that go by it without naming the section. */
  reliedOnBy?: string[];
}

const CHAPTERS: Chapter[] = [
  { code: 'PR', chapter: '24', name: 'Property Code' },
  { code: 'PR', chapter: '91', name: 'Property Code' },
  { code: 'PR', chapter: '92', name: 'Property Code' },
  {
    code: 'PR',
    chapter: '301',
    name: 'Property Code',
    only: ['301.021', '301.022'],
    reliedOnBy: ['src/shared/wording.ts'],
  },
  { code: 'LG', chapter: '250', name: 'Local Government Code', only: ['250.007'] },
  { code: 'TX', chapter: '1', name: 'Tax Code', only: ['1.06'] },
  { code: 'TX', chapter: '31', name: 'Tax Code', only: ['31.02'] },
  { code: 'TX', chapter: '41', name: 'Tax Code', only: ['41.41', '41.43', '41.44', '41.461'] },
  { code: 'GV', chapter: '81', name: 'Government Code', only: ['81.101'] },
  { code: 'GV', chapter: '662', name: 'Government Code', only: ['662.003'] },
  {
    code: 'BC',
    chapter: '322',
    name: 'Business & Commerce Code',
    only: ['322.005', '322.007', '322.008'],
    reliedOnBy: ['src/shared/signing.ts', 'src/server/signing.ts'],
  },
];

/** The government gives out the day of the last change. Its robots.txt asks programs not to take the text. */
const FEDERAL_RULES = [
  { title: '24', part: '100', section: '100.75' },
  { title: '24', part: '100', section: '100.204' },
  { title: '24', part: '100', section: '100.304' },
  { title: '40', part: '745', section: '745.107' },
  { title: '40', part: '745', section: '745.113' },
];

const FEDERAL_FILE = join(KEPT, 'federal.json');
/** Papers go out with this booklet, and EPA wants people to use the newest one. */
const BOOKLET = 'EPA’s booklet about lead';
const MS_TO_WAIT = 60_000;

const fileFor = ({ code, chapter }: Chapter): string => join(KEPT, `${code}.${chapter}.txt`);
const pageFor = ({ code, chapter }: Chapter): string =>
  `https://statutes.capitol.texas.gov/Docs/${code}/htm/${code}.${chapter}.htm`;

/** The legislature's server turns some connections away, and takes the next one. */
const PAUSES_MS = [5_000, 30_000, 120_000];

async function read(url: string, pauses = PAUSES_MS): Promise<Response> {
  const [pause, ...others] = pauses;
  try {
    const response = await fetch(url, {
      headers: { 'user-agent': 'ypuf-law-check' },
      signal: AbortSignal.timeout(MS_TO_WAIT),
    });
    if (response.ok) return response;
    throw new Error(`It answered ${response.status}`);
  } catch (error) {
    if (pause === undefined) throw new Error(`${url} can't be read`, { cause: error });
    console.error(`${url} didn't work. Trying again in ${pause / 1000} seconds.`);
    await setTimeout(pause);
    return read(url, others);
  }
}

async function readChapter(one: Chapter): Promise<Sections> {
  const url = `https://tcss.legis.texas.gov/resources/${one.code}/htm/${one.code}.${one.chapter}.htm`;
  const all = sectionsIn(await (await read(url)).text());
  // A new layout must not look like laws that are gone.
  if (all.size === 0) throw new Error(`${url} has no sections in it`);
  return one.only ? new Map([...all].filter(([number]) => one.only?.includes(number))) : all;
}

const citeOf = ({ title, section }: (typeof FEDERAL_RULES)[number]): string => `${title} CFR ${section}`;

async function lastChangeOf({ title, part, section }: (typeof FEDERAL_RULES)[number]): Promise<string> {
  const url = `https://www.ecfr.gov/api/versioner/v1/versions/title-${title}.json?part=${part}&section=${section}`;
  const { content_versions: versions } = (await (await read(url)).json()) as {
    content_versions: { amendment_date: string }[];
  };
  const last = versions
    .map(({ amendment_date: day }) => day)
    .sort()
    .at(-1);
  if (!last) throw new Error(`${url} has no versions`);
  return last;
}

/** The name of EPA's file, because it changes with each edition. */
async function newestBooklet(): Promise<string> {
  const file = bookletIn(await (await read(EPA_PAGE)).text());
  // A new layout must not look like the same booklet.
  if (file === null) throw new Error(`${EPA_PAGE} has no booklet in English`);
  return file;
}

/** Every file of ypuf's own, except the Chinese, which repeats the English. */
const sources: { path: string; text: string }[] = readdirSync(SOURCE, { recursive: true, encoding: 'utf8' })
  .filter((path) => /\.tsx?$/.test(path) && !path.endsWith('zh.ts'))
  .map((path) => ({
    path: relative(ROOT, join(SOURCE, path)),
    text: readFileSync(join(SOURCE, path), 'utf8'),
  }));

function usersOf(number: string, others: string[] = []): string[] {
  const named = new RegExp(`(?<![\\d.])${number.replace('.', '\\.')}(?!\\d)`);
  const naming = sources.filter(({ text }) => named.test(text)).map(({ path }) => path);
  return [...new Set([...naming, ...others])];
}

/** One after the other, because nobody is waiting, and many at once look like an attack. */
async function readAll() {
  const chapters: { one: Chapter; now: Sections }[] = [];
  for (const one of CHAPTERS) chapters.push({ one, now: await readChapter(one) });
  const rules: { rule: (typeof FEDERAL_RULES)[number]; now: string }[] = [];
  for (const rule of FEDERAL_RULES) rules.push({ rule, now: await lastChangeOf(rule) });
  return { chapters, rules, booklet: await newestBooklet() };
}

async function save(): Promise<void> {
  const { chapters, rules, booklet } = await readAll();
  mkdirSync(KEPT, { recursive: true });
  for (const { one, now } of chapters) writeFileSync(fileFor(one), writeSections(now));
  const known = Object.fromEntries(rules.map(({ rule, now }) => [citeOf(rule), now]));
  writeFileSync(FEDERAL_FILE, `${JSON.stringify({ ...known, [BOOKLET]: booklet }, null, 2)}\n`);
  const count = chapters.reduce((sum, { now }) => sum + now.size, 0);
  console.log(`Kept ${count} sections of Texas law and ${rules.length} federal rules.`);
}

/** GitHub takes 65,536 characters. */
const LONGEST_ISSUE = 60_000;

/**
 * Prints what isn't the way it was, as the text of an issue. Nothing when every word is the same. With "--for-issue",
 * it's short enough for GitHub.
 */
async function check(): Promise<void> {
  const { chapters, rules, booklet } = await readAll();
  const changes: ChangeInCode[] = chapters.flatMap(({ one, now }) =>
    changesIn(readSections(readFileSync(fileFor(one), 'utf8')), now).map((change) => ({
      ...change,
      name: one.name,
      url: pageFor(one),
      usedIn: usersOf(change.number, one.reliedOnBy),
    })),
  );
  const known = JSON.parse(readFileSync(FEDERAL_FILE, 'utf8')) as Record<string, string>;
  const versions: NewVersion[] = rules.flatMap(({ rule, now }) => {
    const from = known[citeOf(rule)] ?? 'never';
    const url = `https://www.ecfr.gov/current/title-${rule.title}/section-${rule.section}`;
    return from === now
      ? []
      : [{ cite: citeOf(rule), url, from, to: `on ${now}`, usedIn: usersOf(rule.section) }];
  });
  const ours = known[BOOKLET] ?? 'none';
  if (ours !== booklet) {
    const usedIn = ['src/shared/lead.ts', 'public/lead'];
    versions.push({ cite: BOOKLET, url: EPA_PAGE, from: ours, to: `to ${booklet}`, usedIn });
  }
  if (changes.length + versions.length === 0) console.error('Every word is the same.');
  else {
    const longest = process.argv.includes('--for-issue') ? LONGEST_ISSUE : undefined;
    console.log(issueFor(changes, versions, longest));
  }
}

const COMMANDS: Record<string, () => Promise<void>> = { check, save };
const command = COMMANDS[process.argv[2] ?? ''];
if (!command) {
  console.error('Use: pnpm laws check, or pnpm laws save');
  process.exit(1);
}
await command();
