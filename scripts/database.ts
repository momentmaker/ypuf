import { execFileSync } from 'node:child_process';
import { HOSTING_FILE, ON_THIS_COMPUTER, readHosting } from './hosting.ts';

/** Loading a county lists hundreds of files. */
const MAX_OUTPUT = 64 * 1024 * 1024;

export type Where = '--local' | '--remote';

export function isWhere(value: string | undefined): value is Where {
  return value === '--local' || value === '--remote';
}

function hostingFor(where: Where) {
  return where === '--local' ? ON_THIS_COMPUTER : readHosting();
}

/** An install can go without property tax. */
export function hasCounties(where: Where): boolean {
  return Boolean(hostingFor(where)?.countiesDatabaseId);
}

/** The people's records, or what appraisal districts say about homes. */
export type DatabaseName = 'records' | 'counties';

function databaseIdOf(where: Where, database: DatabaseName): string {
  const named = where === '--remote' && database === 'counties' && process.env.COUNTIES_DATABASE_ID;
  if (named) return named;
  const hosting = hostingFor(where);
  if (!hosting) throw new Error(`There is no ${HOSTING_FILE} yet. See docs/self-hosting.md.`);
  const databaseId = database === 'records' ? hosting.databaseId : hosting.countiesDatabaseId;
  if (!databaseId) throw new Error(`${HOSTING_FILE} has no countiesDatabaseId. See docs/self-hosting.md.`);
  return databaseId;
}

/** Runs `cf d1 <command> <our database> ...` and returns what it printed. */
export function d1(
  command: string[],
  options: string[],
  where: Where,
  database: DatabaseName = 'records',
): string {
  const args = [
    'd1',
    ...command,
    databaseIdOf(where, database),
    ...options,
    ...(where === '--local' ? ['--local'] : []),
  ];
  return execFileSync('cf', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
    maxBuffer: MAX_OUTPUT,
  });
}
