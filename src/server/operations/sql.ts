import { AppError } from '../errors.ts';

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
  | 'repairs'
  | 'vendors'
  | 'stickers'
  | 'listings'
  | 'listing_posts'
  | 'leases'
  | 'rent_entries'
  | 'messages'
  | 'protests';

export async function clusterOf(db: D1Database, table: ScopedTable, id: string): Promise<string | null> {
  const row = await db
    .prepare(`SELECT cluster_id AS clusterId FROM ${table} WHERE id = ?`)
    .bind(id)
    .first<{ clusterId: string }>();
  return row?.clusterId ?? null;
}
