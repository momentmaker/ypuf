import { d1, isWhere } from './database.ts';
import { limitQuery } from './limit-sql.ts';

const [email, limit, where] = process.argv.slice(2);
if (!email || !limit || !isWhere(where)) {
  console.error('Usage: pnpm set-limit <email> <properties> --remote|--local');
  process.exit(1);
}

const { sql, params } = limitQuery(email, limit, new Date());
const output = d1(['raw'], ['--sql', sql, ...params.flatMap((param) => ['--params', param])], where);
const [{ results }] = JSON.parse(output) as [{ results: { rows: unknown[] } }];
if (results.rows.length === 0) {
  console.error(`No account uses ${email}. They need to sign in once first.`);
  process.exit(1);
}
console.log(`${email} can now have ${limit} properties.`);
