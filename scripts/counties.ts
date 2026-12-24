import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import type { CountyId } from '../src/shared/taxes.ts';
import { type MadeUpHome, madeUpSql } from './counties/made-up.ts';
import { type Offer, worthLoading } from './counties/newest.ts';
import { MADE_UP, type Parcel, type Roll, toSqlFiles } from './counties/parcel.ts';
import {
  type LoadedCounty,
  type LoadedHome,
  whyNotTheSameHomes,
  withLastYear,
} from './counties/same-homes.ts';
import { downloadTravis, offersOfTravis, readTravis } from './counties/travis.ts';
import { downloadWilliamson, offersOfWilliamson, readWilliamson } from './counties/williamson.ts';
import { d1, type Where } from './database.ts';

const USAGE = `Loads what an appraisal district says about every home in the county.
Or homes that don't exist, for showing ypuf to people.

  pnpm counties new --local|--remote
      Whatever the districts have that isn't loaded yet, for both counties
  pnpm counties williamson --local|--remote
  pnpm counties travis <the zip from traviscad.org/publicinformation> --local|--remote
  pnpm counties made-up <a file like scripts/counties/made-up.example.json> --local|--remote

  --preliminary   These are spring values, before protests
  --folder <dir>  Where to keep the prepared files (private/counties)
  --prepare-only  Write the files, but don't load them
  --resume        Go on with a load that stopped partway`;

/** Fewer than this means the district changed its format, and loading would throw good data away. */
const FEWEST_HOMES = 150_000;
const HOMES_PER_READ = 50_000;
const MOST_TRIES = 4;
const SECONDS_BETWEEN_TRIES = 60;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    local: { type: 'boolean' },
    remote: { type: 'boolean' },
    preliminary: { type: 'boolean' },
    folder: { type: 'string', default: join('private', 'counties') },
    'prepare-only': { type: 'boolean' },
    resume: { type: 'boolean' },
  },
});
const [what, file] = positionals;
const stage = values.preliminary ? 'preliminary' : 'certified';
const folderOf = (name: string): string => join(values.folder, name);
const where: Where | null = values.local ? '--local' : values.remote ? '--remote' : null;

interface CountyValues {
  roll: Roll;
  parcels: Parcel[];
}

const fetchWilliamson = async (stage: Roll['stage']): Promise<CountyValues> =>
  readWilliamson(await downloadWilliamson(stage), stage);

async function fetchTravis(stage: Roll['stage'], url: string): Promise<CountyValues> {
  const folder = mkdtempSync(join(tmpdir(), 'ypuf-travis-'));
  const zip = join(folder, 'export.zip');
  try {
    await downloadTravis(url, zip);
    return await readTravis(zip, stage);
  } finally {
    rmSync(folder, { recursive: true });
  }
}

function writeCounty(name: string, { roll, parcels }: CountyValues): void {
  console.log(
    `${parcels.length.toLocaleString('en-US')} homes, ${roll.stage} ${roll.taxYear}, as of ${roll.asOf}`,
  );
  if (parcels.length < FEWEST_HOMES) {
    throw new Error(`That is too few. Check whether the district changed its format. Nothing was loaded.`);
  }
  const before = readCounty(roll.county);
  const problem = whyNotTheSameHomes(before?.homes ?? [], parcels);
  if (problem !== null) {
    throw new Error(`${problem} Check whether the district moved a column. Nothing was loaded.`);
  }
  const now = new Date();
  const complete = before ? withLastYear(parcels, roll, before) : parcels;
  writeSql(name, toSqlFiles(roll, complete, now, before?.newestId ?? null), now);
}

function writeMadeUp(): void {
  if (!file) throw new Error(USAGE);
  const { taxYear, homes }: { taxYear: number; homes: MadeUpHome[] } = JSON.parse(readFileSync(file, 'utf8'));
  const now = new Date();
  writeSql('made-up', [madeUpSql(taxYear, homes, now)], now);
}

/** The names have the time in them, because the database runs each name only once. */
function writeSql(name: string, files: string[], now: Date): void {
  const folder = folderOf(name);
  mkdirSync(folder, { recursive: true });
  for (const old of readdirSync(folder)) if (old.endsWith('.sql')) rmSync(join(folder, old));
  files.forEach((sql, i) => {
    const number = String(i + 1).padStart(4, '0');
    writeFileSync(join(folder, `${number}_${name}_${now.getTime()}.sql`), sql);
  });
}

/** The database remembers which files it has run, so a load that stops can go on where it was. */
async function load(name: string): Promise<void> {
  if (!where) return;
  for (let tries = 1; ; tries += 1) {
    try {
      d1(['migrations', 'apply'], ['--dir', folderOf(name), '--table', 'loads'], where, 'counties');
      console.log('Loaded.');
      return;
    } catch (error) {
      // The county has no records until all of it is in, so this is worth another try.
      if (tries === MOST_TRIES) throw error;
      console.error(`The load stopped partway. Going on in ${SECONDS_BETWEEN_TRIES} seconds.`);
      await setTimeout(SECONDS_BETWEEN_TRIES * 1000);
    }
  }
}

type Cell = string | number | null;

function query<Cells extends Cell[]>(sql: string): Cells[] {
  if (!where) return [];
  const [{ results }] = JSON.parse(d1(['raw'], ['--sql', sql], where, 'counties')) as [
    { results: { rows: Cells[] } },
  ];
  return results.rows;
}

/** What is loaded for a county, without homes that don't exist. Null when that's nothing. */
function readCounty(county: CountyId): LoadedCounty | null {
  const roll = readLoaded().get(county) ?? null;
  const homes: LoadedHome[] = [];
  // The plus keeps the database from using its index on counties, which would read the whole county for every part.
  for (let last = 0; ; ) {
    const rows = query<[number, number, string, string, number, number, number | null]>(
      `SELECT id, tax_year, account, address, living_area, market_value, last_year_value FROM parcels
       WHERE id > ${last} AND +county = '${county}' AND account NOT LIKE '${MADE_UP}%'
       ORDER BY id LIMIT ${HOMES_PER_READ}`,
    );
    for (const [id, taxYear, account, address, livingArea, marketValue, lastYearValue] of rows) {
      homes.push({ taxYear, account, address, livingArea, marketValue, lastYearValue });
      last = id;
    }
    if (rows.length < HOMES_PER_READ) return homes.length === 0 ? null : { roll, homes, newestId: last };
  }
}

function readLoaded(): Map<string, Offer> {
  // Made-up homes have a roll as well, but no county ever loaded that one.
  const sql = `SELECT county, tax_year, stage FROM rolls WHERE EXISTS
    (SELECT 1 FROM parcels WHERE parcels.county = rolls.county AND account NOT LIKE '${MADE_UP}%')`;
  const rows = query<[county: string, taxYear: number, stage: Roll['stage']]>(sql);
  return new Map(rows.map(([county, taxYear, stage]) => [county, { taxYear, stage }]));
}

async function loadNew(): Promise<void> {
  const loaded = readLoaded();
  const today = new Date().toISOString().slice(0, 10);
  const choose = <Found extends Offer>(name: string, offers: Found[]): Found | null => {
    const found = worthLoading(offers, loaded.get(name) ?? null, today);
    console.log(found ? `${name}: ${found.stage} ${found.taxYear} is new.` : `${name}: nothing new.`);
    return found;
  };
  const counties = {
    williamson: async () => {
      const found = choose('williamson', await offersOfWilliamson());
      return found && fetchWilliamson(found.stage);
    },
    travis: async () => {
      const found = choose('travis', await offersOfTravis());
      return found && fetchTravis(found.stage, found.url);
    },
  };
  for (const [name, fetchNew] of Object.entries(counties)) {
    try {
      const values = await fetchNew();
      if (!values) continue;
      writeCounty(name, values);
      await load(name);
    } catch (error) {
      // The other county can still load.
      console.error(error);
      process.exitCode = 1;
    }
  }
}

function explain(): void {
  console.error(USAGE);
  process.exitCode = 1;
}

async function run(): Promise<void> {
  if (!what || (!where && !values['prepare-only'])) return explain();
  if (what === 'new') return loadNew();
  if (what === 'made-up') writeMadeUp();
  else if (values.resume) console.log('Going on with the files that are there.');
  else if (what === 'williamson') writeCounty(what, await fetchWilliamson(stage));
  else if (what === 'travis' && file) writeCounty(what, await readTravis(file, stage));
  else return explain();
  await load(what);
}

await run();
