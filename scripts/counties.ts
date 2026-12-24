import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { type Parcel, type Roll, toSqlFiles } from './counties/parcel.ts';
import { readTravis } from './counties/travis.ts';
import { downloadWilliamson, readWilliamson } from './counties/williamson.ts';
import { d1, type Where } from './database.ts';

const USAGE = `Loads what an appraisal district says about every home in the county.

  pnpm counties williamson --local|--remote
  pnpm counties travis <the zip from traviscad.org/publicinformation> --local|--remote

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
const [county, zip] = positionals;
const stage = values.preliminary ? 'preliminary' : 'certified';
const where: Where | null = values.local ? '--local' : values.remote ? '--remote' : null;

async function read(): Promise<{ roll: Roll; parcels: Parcel[] } | null> {
  if (county === 'williamson') return readWilliamson(await downloadWilliamson(stage), stage);
  if (county === 'travis' && zip) return readTravis(zip, stage);
  return null;
}

async function prepare(folder: string): Promise<void> {
  const result = await read();
  if (!result) throw new Error(USAGE);
  const { roll, parcels } = result;
  console.log(
    `${parcels.length.toLocaleString('en-US')} homes, ${roll.stage} ${roll.taxYear}, as of ${roll.asOf}`,
  );
  if (parcels.length < FEWEST_HOMES) {
    throw new Error(`That is too few. Check whether the district changed its format. Nothing was loaded.`);
  }
  mkdirSync(folder, { recursive: true });
  for (const old of readdirSync(folder)) if (old.endsWith('.sql')) rmSync(join(folder, old));
  const now = new Date();
  toSqlFiles(roll, parcels, now).forEach((sql, i) => {
    const number = String(i + 1).padStart(4, '0');
    writeFileSync(join(folder, `${number}_${roll.county}_${now.getTime()}.sql`), sql);
  });
}

if (!county || (!where && !values['prepare-only'])) {
  console.error(USAGE);
  process.exit(1);
}
const folder = join(values.folder, county);
if (!values.resume) await prepare(folder);
if (where) {
  // The database remembers which files it has run, so a load that stops can go on where it was.
  d1(['migrations', 'apply'], ['--dir', folder, '--table', 'loads'], where, 'counties');
  console.log('Loaded.');
}
