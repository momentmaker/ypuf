import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * Prints the triggers that note what an AI's change does to a row. After a migration adds a column, that same migration
 * needs new ones for the table: node scripts/undo-triggers.ts expenses
 */
const MIGRATIONS = join(import.meta.dirname, '..', 'migrations');

const db = new DatabaseSync(':memory:');
for (const file of readdirSync(MIGRATIONS).sort()) db.exec(readFileSync(join(MIGRATIONS, file), 'utf8'));

function triggersFor(table: string): string {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (columns.length === 0) throw new Error(`There is no table ${table}`);
  // Joined as text, because functions in D1 take 32 arguments at most.
  const rowAsJson = (row: 'OLD' | 'NEW') =>
    `'{${columns.map(({ name }, i) => `${i > 0 ? ',' : ''}"${name}":' || json_quote(${row}.${name}) || '`).join('')}}'`;
  const trigger = (name: string, event: string, before: string, after: string) => `
DROP TRIGGER IF EXISTS ${table}_${name}_noted;
CREATE TRIGGER ${table}_${name}_noted AFTER ${event} ON ${table} WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, '${table}', ${before}, ${after} FROM noting;
END;`;
  return [
    trigger('insert', 'INSERT', 'NULL', rowAsJson('NEW')),
    trigger('update', 'UPDATE', rowAsJson('OLD'), rowAsJson('NEW')),
    trigger('delete', 'DELETE', rowAsJson('OLD'), 'NULL'),
  ].join('');
}

console.log(process.argv.slice(2).map(triggersFor).join('\n').trim());
