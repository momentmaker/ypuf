import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { type MadeUpHome, madeUpSql } from './counties/made-up.ts';
import { type Parcel, type Roll, toSqlFiles } from './counties/parcel.ts';
import { readTravis } from './counties/travis.ts';
import { downloadWilliamson, readWilliamson } from './counties/williamson.ts';
import { d1, type Where } from './database.ts';

const USAGE = `Loads what an appraisal district says about every home in the county.
Or homes that don't exist, for showing ypuf to people. Those go in after the real ones.

  pnpm counties williamson --local|--remote
  pnpm counties travis <the zip from traviscad.org/publicinformation> --local|--remote
  pnpm counties made-up <a file like scripts/counties/made-up.example.json> --local|--remote

  --preliminary   These are spring values, before protests
  --folder <dir>  Where to keep the prepared files (private/counties)
  --prepare-only  Write the files, but don't load them
  --resume        Go on with a load that stopped partway`;

/** Fewer than this means the district changed its format, and loading would throw good data away. */
const FEWEST_HOMES = 150_000;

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
const where: Where | null = values.local ? '--local' : values.remote ? '--remote' : null;

async function read(): Promise<{ roll: Roll; parcels: Parcel[] } | null> {
  if (what === 'williamson') return readWilliamson(await downloadWilliamson(stage), stage);
  if (what === 'travis' && file) return readTravis(file, stage);
  return null;
}

async function writeCounty(folder: string): Promise<void> {
  const result = await read();
  if (!result) throw new Error(USAGE);
  const { roll, parcels } = result;
  console.log(
    `${parcels.length.toLocaleString('en-US')} homes, ${roll.stage} ${roll.taxYear}, as of ${roll.asOf}`,
  );
  if (parcels.length < FEWEST_HOMES) {
    throw new Error(`That is too few. Check whether the district changed its format. Nothing was loaded.`);
  }
  const now = new Date();
  writeSql(folder, toSqlFiles(roll, parcels, now), now);
}

function writeMadeUp(folder: string): void {
  if (!file) throw new Error(USAGE);
  const { taxYear, homes }: { taxYear: number; homes: MadeUpHome[] } = JSON.parse(readFileSync(file, 'utf8'));
  const now = new Date();
  writeSql(folder, [madeUpSql(taxYear, homes, now)], now);
}

/** The names have the time in them, because the database runs each name only once. */
function writeSql(folder: string, files: string[], now: Date): void {
  mkdirSync(folder, { recursive: true });
  for (const old of readdirSync(folder)) if (old.endsWith('.sql')) rmSync(join(folder, old));
  files.forEach((sql, i) => {
    const number = String(i + 1).padStart(4, '0');
    writeFileSync(join(folder, `${number}_${what}_${now.getTime()}.sql`), sql);
  });
}

if (!what || (!where && !values['prepare-only'])) {
  console.error(USAGE);
  process.exit(1);
}
const folder = join(values.folder, what);
if (what === 'made-up') writeMadeUp(folder);
else if (!values.resume) await writeCounty(folder);
if (where) {
  // The database remembers which files it has run, so a load that stops can go on where it was.
  d1(['migrations', 'apply'], ['--dir', folder, '--table', 'loads'], where, 'counties');
  console.log('Loaded.');
}
