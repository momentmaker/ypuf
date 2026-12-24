import { execFileSync } from 'node:child_process';
import { ON_THIS_COMPUTER, readHosting } from './hosting.ts';

export type Where = '--local' | '--remote';

export function isWhere(value: string | undefined): value is Where {
  return value === '--local' || value === '--remote';
}

/** Runs `cf d1 <command> <our database> ...` and returns what it printed. */
export function d1(command: string[], options: string[], where: Where): string {
  const isLocal = where === '--local';
  const hosting = isLocal ? ON_THIS_COMPUTER : readHosting();
  if (!hosting) throw new Error('There is no hosting.json yet. See docs/self-hosting.md.');
  const args = ['d1', ...command, hosting.databaseId, ...options, ...(isLocal ? ['--local'] : [])];
  return execFileSync('cf', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
}
