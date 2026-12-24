import { execFileSync } from 'node:child_process';
import { limitSql } from './limit-sql.ts';

const [email, limit, where] = process.argv.slice(2);
if (!email || !limit || (where !== '--remote' && where !== '--local')) {
  console.error('Usage: pnpm set-limit <email> <properties> --remote|--local');
  process.exit(1);
}

const output = execFileSync(
  'wrangler',
  ['d1', 'execute', 'ypuf', where, '--yes', '--json', '--command', limitSql(email, limit, new Date())],
  { encoding: 'utf8' },
);
const [{ results }] = JSON.parse(output) as [{ results: unknown[] }];
if (results.length === 0) {
  console.error(`No account uses ${email}. They need to sign in once first.`);
  process.exit(1);
}
console.log(`${email} can now have ${limit} properties.`);
