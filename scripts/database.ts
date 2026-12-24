import { execFileSync } from 'node:child_process';
import { DATABASE_ID } from '../cloudflare.config.ts';

export type Where = '--local' | '--remote';

export function isWhere(value: string | undefined): value is Where {
  return value === '--local' || value === '--remote';
}

/** Runs `cf d1 <command> <our database> ...` and returns what it printed. */
export function d1(command: string[], options: string[], where: Where): string {
  const args = ['d1', ...command, DATABASE_ID, ...options];
  if (where === '--local') args.push('--local');
  return execFileSync('cf', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
}
