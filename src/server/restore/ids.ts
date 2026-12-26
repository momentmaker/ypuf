import type { Role } from '../../shared/roles.ts';
import type { AccountContext } from '../context.ts';
import { inParts, type Row } from '../operations/sql.ts';
import type { TableName } from './tables.ts';

const UUID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g;

export type Records = Map<TableName, Row[]>;

/** gone: it's missing. here: this person runs it. not_yours: they can see it, and someone else runs it. */
export type ClusterState = 'gone' | 'here' | 'not_yours';

export const nameOf = (table: TableName, rowId: Row[string]): string => `${table} ${rowId}`;

export interface Settled {
  clusterId: string;
  state: ClusterState;
  records: Records;
  /** Which of the records exist now, by `nameOf`, and in which cluster. */
  places: Map<string, string>;
}

type Backup = { clusterId: string; records: Records };

/**
 * Keeps the ids of a backup wherever it can, so that links and printed stickers go on working. Where an id belongs to
 * someone else by now, such as a former partner who restored the same rentals first, this person gets one of their
 * own. It's the same one each time, so that restoring twice still adds nothing.
 */
export async function settleIds(ctx: AccountContext, backup: Backup): Promise<Settled> {
  const { clusterId, state } = await settleCluster(ctx, backup.clusterId);
  const places = await findRecords(ctx.db, clusterId, backup.records);
  const isOthers = (table: TableName, rowId: Row[string]) =>
    (places.get(nameOf(table, rowId)) ?? clusterId) !== clusterId;
  const taken = [...backup.records].flatMap(([table, rows]) =>
    rows.flatMap(({ id = null }) => (id !== null && isOthers(table, id) ? [String(id)] : [])),
  );
  const newIds = await ownIds(ctx, [
    ...taken,
    ...(await paymentsOfOthers(ctx.db, clusterId, backup.records.get('expenses') ?? [])),
    ...(await restoredAsOwn(ctx, clusterId, backup.records)),
  ]);
  if (newIds.size === 0) return { clusterId, state, records: backup.records, places };
  const records = rename(backup.records, newIds);
  return { clusterId, state, records, places: await findRecords(ctx.db, clusterId, records) };
}

async function settleCluster(
  { db, actor, vault }: AccountContext,
  original: string,
): Promise<{ clusterId: string; state: ClusterState }> {
  const own = await vault.ownId(original, actor.userId);
  const { results } = await db
    .prepare(
      `SELECT c.id, m.role FROM clusters c LEFT JOIN memberships m ON m.cluster_id = c.id AND m.user_id = ?1
       WHERE c.id IN (?2, ?3)`,
    )
    .bind(actor.userId, original, own)
    .all<{ id: string; role: Role | null }>();
  const roles = new Map(results.map(({ id, role }) => [id, role]));
  const runs = [original, own].find((clusterId) => roles.get(clusterId) === 'admin');
  if (runs) return { clusterId: runs, state: 'here' };
  if (roles.get(original)) return { clusterId: original, state: 'not_yours' };
  return { clusterId: roles.has(original) ? own : original, state: 'gone' };
}

const PLACES_OF_FILES = ['files', 'files_to_come', 'trashed_files'];

/** A file that waits under Deleted is missing here. Under somebody else's Deleted, it's theirs. */
async function findRecords(
  db: D1Database,
  clusterId: string,
  records: Records,
): Promise<Map<string, string>> {
  const questions = [...records].flatMap(([table, rows]) => {
    const ids = rows.flatMap((row) => row.id ?? []);
    const tables = table === 'files' ? PLACES_OF_FILES : [table];
    return tables.flatMap((from) => inParts(ids).map((part) => ({ table, from, part })));
  });
  if (questions.length === 0) return new Map();
  const answers = await db.batch<{ id: string; clusterId: string }>(
    questions.map(({ from, part }) =>
      db
        .prepare(
          `SELECT id, cluster_id AS clusterId FROM ${from} WHERE id IN (SELECT value FROM json_each(?1))
           ${from === 'trashed_files' ? 'AND cluster_id <> ?2' : 'AND ?2 IS NOT NULL'}`,
        )
        .bind(JSON.stringify(part), clusterId),
    ),
  );
  return new Map(
    questions.flatMap(({ table }, i) =>
      (answers[i]?.results ?? []).map((row) => [nameOf(table, row.id), row.clusterId] as const),
    ),
  );
}

/** The parts of one payment share an id, and it isn't the id of any record. */
async function paymentsOfOthers(db: D1Database, clusterId: string, expenses: Row[]): Promise<string[]> {
  const payments = [...new Set(expenses.flatMap((row) => row.payment_id ?? []))];
  const found = await Promise.all(
    inParts(payments).map((part) =>
      db
        .prepare(
          `SELECT DISTINCT payment_id AS id FROM expenses
           WHERE cluster_id <> ? AND payment_id IN (SELECT value FROM json_each(?))`,
        )
        .bind(clusterId, JSON.stringify(part))
        .all<{ id: string }>(),
    ),
  );
  return found.flatMap(({ results }) => results.map(({ id }) => id));
}

/** What another rental or a payment may share, so it can be here without the rental that is being put back. */
const SHARED_IDS = [
  { table: 'properties', column: 'id' },
  { table: 'owners', column: 'id' },
  { table: 'vendors', column: 'id' },
  { table: 'expense_names', column: 'id' },
  { table: 'expenses', column: 'payment_id' },
] as const;

/** What came back under an id of its own before, when the usual one was somebody else's. That may be free again now. */
async function restoredAsOwn(ctx: AccountContext, clusterId: string, records: Records): Promise<string[]> {
  const asked = await Promise.all(
    SHARED_IDS.map(async ({ table, column }) => ({
      table,
      column,
      own: await ownIds(
        ctx,
        (records.get(table) ?? []).flatMap((row) => (row[column] ? [String(row[column])] : [])),
      ),
    })),
  );
  const answers = await ctx.db.batch<{ id: string }>(
    asked.map(({ table, column, own }) =>
      ctx.db
        .prepare(
          `SELECT DISTINCT ${column} AS id FROM ${table}
           WHERE cluster_id = ? AND ${column} IN (SELECT value FROM json_each(?))`,
        )
        .bind(clusterId, JSON.stringify([...own.values()])),
    ),
  );
  return asked.flatMap(({ own }, i) => {
    const there = new Set(answers[i]?.results.map(({ id }) => id));
    return [...own].flatMap(([original, id]) => (there.has(id) ? [original] : []));
  });
}

async function ownIds({ vault, actor }: AccountContext, ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  const own = await Promise.all(unique.map((id) => vault.ownId(id, actor.userId)));
  return new Map(unique.map((id, i) => [id, own[i] ?? id]));
}

/** An id can be in any column, such as what a line of the log is about. Longer text keeps what it says. */
function rename(records: Records, newIds: ReadonlyMap<string, string>): Records {
  const renamed = (column: string, value: Row[string]) => {
    if (typeof value !== 'string') return value;
    // The photos on a paper, and the ones of a notice, are inside it.
    if (column === 'paper_json' || column === 'files_json')
      return value.replace(UUID, (id) => newIds.get(id) ?? id);
    return newIds.get(value) ?? value;
  };
  return new Map(
    [...records].map(([table, rows]) => [
      table,
      rows.map((row) =>
        Object.fromEntries(Object.entries(row).map(([column, value]) => [column, renamed(column, value)])),
      ),
    ]),
  );
}
