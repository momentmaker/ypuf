import { applyMigrations } from './apply-migrations.ts';
import { isWhere } from './database.ts';

const where = process.argv[2];
if (!isWhere(where)) {
  console.error('Usage: node scripts/migrate.ts --remote|--local');
  process.exit(1);
}
applyMigrations(where);
