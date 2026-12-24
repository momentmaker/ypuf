import type { Role } from '../../shared/roles.ts';
import type { AccountContext } from '../context.ts';
import { inParts, type Row } from '../operations/sql.ts';
import type { TableName } from './tables.ts';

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
  const places = await findRecords(ctx.db, backup.records);
  const isOthers = (table: TableName, rowId: Row[string]) =>
    (places.get(nameOf(table, rowId)) ?? clusterId) !== clusterId;
  const taken = [...backup.records].flatMap(([table, rows]) =>
    rows.flatMap(({ id = null }) => (id !== null && isOthers(table, id) ? [String(id)] : [])),
  );
  const newIds = await ownIds(ctx, [
    ...taken,
    ...(await paymentsOfOthers(ctx.db, clusterId, backup.records.get('expenses') ?? [])),
    ...(await restoredAsOwn(ctx, clusterId, backup.records.get('properties') ?? [])),
  ]);
  if (newIds.size === 0) return { clusterId, state, records: backup.records, places };
  const records = rename(backup.records, newIds);
  return { clusterId, state, records, places: await findRecords(ctx.db, records) };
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
  const stateFor = (role: Role): ClusterState => (role === 'admin' ? 'here' : 'not_yours');
  for (const clusterId of [original, own]) {
    const role = roles.get(clusterId);
    if (role) return { clusterId, state: stateFor(role) };
  }
  return { clusterId: roles.has(original) ? own : original, state: 'gone' };
}

async function findRecords(db: D1Database, records: Records): Promise<Map<string, string>> {
  const questions = [...records].flatMap(([table, rows]) => {
    const ids = rows.flatMap((row) => row.id ?? []);
    const tables = table === 'files' ? ['files', 'files_to_come'] : [table];
    return tables.flatMap((from) => inParts(ids).map((part) => ({ table, from, part })));
  });
  if (questions.length === 0) return new Map();
  const answers = await db.batch<{ id: string; clusterId: string }>(
    questions.map(({ from, part }) =>
      db
        .prepare(
          `SELECT id, cluster_id AS clusterId FROM ${from} WHERE id IN (SELECT value FROM json_each(?))`,
        )
        .bind(JSON.stringify(part)),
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

/** Rentals that came back under an id of their own before, when the usual one was somebody else's. */
async function restoredAsOwn(ctx: AccountContext, clusterId: string, properties: Row[]): Promise<string[]> {
  const own = await ownIds(
    ctx,
    properties.map(({ id }) => String(id)),
  );
  const { results } = await ctx.db
    .prepare('SELECT id FROM properties WHERE cluster_id = ? AND id IN (SELECT value FROM json_each(?))')
    .bind(clusterId, JSON.stringify([...own.values()]))
    .all<{ id: string }>();
  const there = new Set(results.map(({ id }) => id));
  return [...own].flatMap(([original, id]) => (there.has(id) ? [original] : []));
}

async function ownIds({ vault, actor }: AccountContext, ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  const own = await Promise.all(unique.map((id) => vault.ownId(id, actor.userId)));
  return new Map(unique.map((id, i) => [id, own[i] ?? id]));
}

/** An id can be in any column, such as what a line of the log is about. Longer text keeps what it says. */
function rename(records: Records, newIds: ReadonlyMap<string, string>): Records {
  const renamed = (value: Row[string]) => (typeof value === 'string' ? (newIds.get(value) ?? value) : value);
  return new Map(
    [...records].map(([table, rows]) => [
      table,
      rows.map((row) =>
        Object.fromEntries(Object.entries(row).map(([column, value]) => [column, renamed(value)])),
      ),
    ]),
  );
}
