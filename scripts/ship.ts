import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { applyMigrations } from './apply-migrations.ts';
import { readHosting } from './hosting.ts';

const SECRETS = 'secrets.env';

const isRehearsal = process.argv.includes('--dry-run');
const hosting = readHosting();
if (!hosting) {
  console.error('There is no hosting.json yet. docs/self-hosting.md shows how to make one.');
  process.exit(1);
}

if (!isRehearsal) applyMigrations('--remote');
const options = [
  ...(existsSync(SECRETS) ? ['--secrets-file', SECRETS] : []),
  ...(isRehearsal ? ['--dry-run'] : []),
];
execFileSync('cf', ['deploy', ...options], { stdio: 'inherit' });
if (!isRehearsal) console.log(`\nypuf is at ${hosting.address}`);
