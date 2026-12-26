import { AppError } from '../errors.ts';

/** Each statement may carry this much. D1 stops at 2 MB. */
const MOST_CHARACTERS = 1_000_000;

export type Row = Record<string, string | number | null>;

/** Column names come from code, never from input. */
export function insertValues(row: Row): { columns: string; placeholders: string; values: Row[string][] } {
  const columns = Object.keys(row);
  return {
    columns: columns.join(', '),
    placeholders: columns.map(() => '?').join(', '),
    values: Object.values(row),
  };
}

/**
 * Adds many rows in one statement, by sending them as one JSON value. A column that a row leaves out is null.
 * Table and column names come from code, never from input. In `where`, `value` is the row being added, and ?2 and up
 * are `params`.
 */
export function insertMany(
  db: D1Database,
  table: string,
  rows: Row[],
  where = 'true',
  params: Row[string][] = [],
): D1PreparedStatement {
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const values = columns.map((column) => `value ->> '$.${column}'`);
  return db
    .prepare(
      `INSERT INTO ${table} (${columns.join(', ')}) SELECT ${values.join(', ')} FROM json_each(?) WHERE ${where}`,
    )
    .bind(JSON.stringify(rows), ...params);
}

/** Splits up what is too much for one statement. */
export function inParts<Item>(items: Item[]): Item[][] {
  const parts: Item[][] = [];
  let room = 0;
  for (const item of items) {
    const size = JSON.stringify(item).length;
    if (size > room) {
      parts.push([]);
      room = MOST_CHARACTERS;
    }
    parts.at(-1)?.push(item);
    room -= size;
  }
  return parts;
}

/** The same as `insertMany`, for any number of rows. */
export function insertInParts(
  db: D1Database,
  table: string,
  rows: Row[],
  where?: string,
  params?: Row[string][],
): D1PreparedStatement[] {
  return inParts(rows).map((part) => insertMany(db, table, part, where, params));
}

/** Column names come from code, never from input. */
export function assignments(row: Row): { set: string; values: Row[string][] } {
  const columns = Object.keys(row);
  if (columns.length === 0) throw new AppError('invalid_input', 'Say what to change.');
  return { set: columns.map((column) => `${column} = ?`).join(', '), values: Object.values(row) };
}

export function withoutUndefined(row: Record<string, string | number | null | undefined>): Row {
  return Object.fromEntries(Object.entries(row).filter(([, value]) => value !== undefined)) as Row;
}

export function countOf(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** Ends a sentence about deleting something with what goes along with it, if anything does. */
export function alongWith(...contents: [count: number, one: string, many?: string][]): string {
  const some = contents.filter(([count]) => count > 0).map((content) => countOf(...content));
  return some.length === 0 ? '' : `, with ${some.join(' and ')}`;
}

type ScopedTable =
  | 'properties'
  | 'expenses'
  | 'expense_names'
  | 'bills'
  | 'owners'
  | 'invitations'
  | 'approvals'
  | 'files'
  | 'trashed_files'
  | 'equipment'
  | 'repairs'
  | 'vendors'
  | 'stickers'
  | 'listings'
  | 'listing_posts'
  | 'applications'
  | 'applicants'
  | 'notices'
  | 'leases'
  | 'rent_entries'
  | 'messages'
  | 'signings'
  | 'own_papers'
  | 'protests';

/** Not the PDFs that papers are made from, which have a place of their own. */
export const isOnShow = (file: string): string =>
  `NOT EXISTS (SELECT 1 FROM own_papers WHERE file_id = ${file}.id)
   AND NOT EXISTS (SELECT 1 FROM signings WHERE sent_file_id = ${file}.id)`;

export async function clusterOf(db: D1Database, table: ScopedTable, id: string): Promise<string | null> {
  const row = await db
    .prepare(`SELECT cluster_id AS clusterId FROM ${table} WHERE id = ?`)
    .bind(id)
    .first<{ clusterId: string }>();
  return row?.clusterId ?? null;
}
