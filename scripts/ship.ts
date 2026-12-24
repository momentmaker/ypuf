import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { applyMigrations } from './apply-migrations.ts';
import { HOSTING_FILE, readHosting, SECRETS_FILE } from './hosting.ts';

const isRehearsal = process.argv.includes('--dry-run');
const hosting = readHosting();
if (!hosting) {
  console.error(`There is no ${HOSTING_FILE} yet. docs/self-hosting.md shows how to make one.`);
  process.exit(1);
}

if (!isRehearsal) applyMigrations('--remote');
const options = [
  ...(existsSync(SECRETS_FILE) ? ['--secrets-file', SECRETS_FILE] : []),
  ...(isRehearsal ? ['--dry-run'] : []),
];
execFileSync('cf', ['deploy', ...options], { stdio: 'inherit' });
if (!isRehearsal) console.log(`\nypuf is at ${hosting.address}`);
