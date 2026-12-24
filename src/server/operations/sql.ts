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

type ScopedTable = 'properties' | 'expenses' | 'bills' | 'owners' | 'invitations' | 'approvals' | 'files';

export async function clusterOf(db: D1Database, table: ScopedTable, id: string): Promise<string | null> {
  const row = await db
    .prepare(`SELECT cluster_id AS clusterId FROM ${table} WHERE id = ?`)
    .bind(id)
    .first<{ clusterId: string }>();
  return row?.clusterId ?? null;
}
