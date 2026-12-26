import { z } from 'zod';
import { type AiChange, UNDO_DAYS } from '../../shared/ai-changes.ts';
import { MS_PER_DAY } from '../../shared/dates.ts';
import { type ClusterContext, NOT_AGENTS } from '../context.ts';
import { AppError } from '../errors.ts';
import { sweepDeletedFiles } from '../files.ts';
import { clusterChange, clusterRead } from '../operation.ts';
import {
  keyColumns,
  NOTED_TABLES,
  type NotedChange,
  type NotedRow,
  type NotedTable,
  planUndo,
  type Records,
  type UndoPlan,
  type WhyKept,
} from '../undo.ts';
import { id } from './fields.ts';
import { countOf, inParts, insertMany, type Row } from './sql.ts';

const MOST_AT_ONCE = 1000;

type AiChangeRow = Omit<AiChange, 'undo'> & { isUndone: number; canUndo: number };

interface NotedRowJson {
  changeId: string;
  tableName: NotedTable;
  oldJson: string | null;
  newJson: string | null;
}

interface LoggedChange {
  id: string;
  agent: string;
  summary: string;
}

const WHY_KEPT: Record<WhyKept, string> = {
  changed: 'Somebody changed it since, so it stays the way it is now.',
  in_use: 'Something else hangs on it by now, so it stays.',
  place_taken: 'Something else has its place by now, so it stays.',
  files_gone: 'Files were deleted with it, and those are gone for good.',
};

/** Somebody may save while an undo is being worked out. Whatever they do adds a line to the log. */
const NOTHING_NEW = '(SELECT max(rowid) FROM activity_log WHERE cluster_id = ?2) = ?3';
/** That the first statement of this very undo went through. Another one may have taken back the same thing. */
const isDone = (placeholder: string) =>
  `EXISTS (SELECT 1 FROM undone_changes WHERE undo_id = ${placeholder})`;

/** Newest first, and only what can still be taken back. */
async function findChanges(
  ctx: ClusterContext,
  changeIds: string[],
): Promise<(LoggedChange & NotedChange)[]> {
  const wanted = JSON.stringify(changeIds);
  const [logged, noted] = await ctx.db.batch([
    ctx.db
      .prepare(
        `SELECT id, agent_name AS agent, summary FROM activity_log a
         WHERE cluster_id = ?1 AND id IN (SELECT value FROM json_each(?2))
           AND EXISTS (SELECT 1 FROM row_changes WHERE change_id = a.id)
         ORDER BY created_at DESC, rowid DESC`,
      )
      .bind(ctx.clusterId, wanted),
    ctx.db
      .prepare(
        `SELECT change_id AS changeId, table_name AS tableName, old_json AS oldJson, new_json AS newJson
         FROM row_changes WHERE change_id IN (SELECT value FROM json_each(?)) ORDER BY id`,
      )
      .bind(wanted),
  ]);
  const read = (json: string | null) => (json === null ? null : (JSON.parse(json) as Row));
  const rows = Map.groupBy((noted?.results ?? []) as NotedRowJson[], ({ changeId }) => changeId);
  return ((logged?.results ?? []) as LoggedChange[]).map((change) => ({
    ...change,
    rows: (rows.get(change.id) ?? []).map(
      ({ tableName, oldJson, newJson }): NotedRow => ({
        table: tableName,
        before: read(oldJson),
        after: read(newJson),
      }),
    ),
  }));
}

/** Everything in the cluster, and the last line of its log, which grows with every change. */
async function loadRecords({
  db,
  clusterId,
}: ClusterContext): Promise<{ records: Records; lastLine: number }> {
  const [log, ...tables] = await db.batch<Row>([
    db.prepare('SELECT max(rowid) AS lastLine FROM activity_log WHERE cluster_id = ?').bind(clusterId),
    ...NOTED_TABLES.map((table) => db.prepare(`SELECT * FROM ${table} WHERE cluster_id = ?`).bind(clusterId)),
  ]);
  return {
    records: new Map(NOTED_TABLES.map((table, i) => [table, tables[i]?.results ?? []])),
    lastLine: Number(log?.results[0]?.lastLine),
  };
}

/** Two rows can swap names, and then neither can have its old one back before the other gives it up. */
const NAMED: NotedTable[] = ['units', 'expense_names'];

/** Rows point at each other in every direction, so the links are only checked once all of them are right. */
function statementsFor(
  { db, clusterId }: ClusterContext,
  { remove, put }: UndoPlan,
  undoId: string,
): D1PreparedStatement[] {
  // A row noted before its table got another column doesn't have it, and keeps what is there now.
  const byTable = (rows: UndoPlan['put']) =>
    [...Map.groupBy(rows, ({ table, row }) => `${table} ${Object.keys(row).join()}`).values()].flatMap(
      (all) =>
        inParts(all.map(({ row }) => row)).flatMap((part) =>
          all[0] ? [{ table: all[0].table, rows: part }] : [],
        ),
    );
  const isOneOf = (table: NotedTable) => {
    const isIt = keyColumns(table).map((column) => `${table}.${column} = value ->> '$.${column}'`);
    return `cluster_id = ?1 AND ${isDone('?3')}
      AND EXISTS (SELECT 1 FROM json_each(?2) WHERE ${isIt.join(' AND ')})`;
  };
  return [
    db.prepare('PRAGMA defer_foreign_keys = on'),
    ...byTable(remove).map(({ table, rows }) =>
      db
        .prepare(`DELETE FROM ${table} WHERE ${isOneOf(table)}`)
        .bind(clusterId, JSON.stringify(rows), undoId),
    ),
    ...byTable(put)
      .filter(({ table }) => NAMED.includes(table))
      .map(({ table, rows }) =>
        db
          .prepare(`UPDATE ${table} SET name = 'undo ' || id WHERE ${isOneOf(table)}`)
          .bind(clusterId, JSON.stringify(rows), undoId),
      ),
    ...byTable(put).map(({ table, rows }) => {
      const keys = keyColumns(table);
      const others = Object.keys(rows[0] ?? {}).filter((column) => !keys.includes(column));
      const replace = others.map((column) => `${column} = excluded.${column}`).join(', ');
      const where = `${isDone('?2')} ON CONFLICT (${keys.join(', ')}) DO UPDATE SET ${replace}`;
      return insertMany(db, table, rows, where, [undoId]);
    }),
  ];
}

export const aiChangeOperations = [
  clusterRead({
    name: 'list_ai_changes',
    description:
      'What AI agents did in a cluster, newest first. It says which of it the owner can still take back on the ypuf website.',
    input: z.strictObject({
      clusterId: id,
      limit: z.number().int().min(1).max(MOST_AT_ONCE).default(100),
    }),
    role: 'viewer',
    findCluster: async (_db, input) => input.clusterId,
    async read(ctx, { limit }): Promise<AiChange[]> {
      const { results } = await ctx.db
        .prepare(
          `SELECT a.id, a.agent_name AS agent, COALESCE(NULLIF(u.name, ''), u.email) AS person, a.summary,
                  a.created_at AS createdAt, EXISTS (SELECT 1 FROM undone_changes WHERE change_id = a.id) AS isUndone,
                  EXISTS (SELECT 1 FROM row_changes WHERE change_id = a.id) AS canUndo
           FROM activity_log a LEFT JOIN "user" u ON u.id = a.user_id
           WHERE a.cluster_id = ?1 AND a.agent_name IS NOT NULL
             AND a.agent_name NOT IN (SELECT value FROM json_each(?2))
           ORDER BY a.created_at DESC, a.rowid DESC LIMIT ?3`,
        )
        .bind(ctx.clusterId, JSON.stringify(NOT_AGENTS), limit)
        .all<AiChangeRow>();
      return results.map(({ isUndone, canUndo, ...change }) => ({
        ...change,
        undo: isUndone === 1 ? 'done' : canUndo === 1 ? 'possible' : null,
      }));
    },
  }),

  clusterChange({
    name: 'undo_changes',
    description: 'Take back what an AI did. What somebody changed or built on since stays.',
    input: z.strictObject({ clusterId: id, changeIds: z.array(id).min(1).max(MOST_AT_ONCE) }),
    role: 'manager',
    findCluster: async (_db, input) => input.clusterId,
    access: 'person',
    async change(ctx, { changeIds }) {
      const changes = await findChanges(ctx, changeIds);
      const [newest] = changes;
      if (!newest) throw new AppError('conflict', 'That was taken back already, or it’s too long ago.');
      const { records, lastLine } = await loadRecords(ctx);
      const plan = planUndo(changes, records);
      const [firstKept] = plan.kept;
      if (plan.undone.length === 0 && firstKept) throw new AppError('conflict', WHY_KEPT[firstKept.why]);
      const undoId = crypto.randomUUID();
      const undoneAt = ctx.now.toISOString();
      const done = plan.undone.map((changeId) => ({
        change_id: changeId,
        undo_id: undoId,
        undone_at: undoneAt,
      }));
      const [only, ...others] = changes.filter((change) => plan.undone.includes(change.id));
      const summaryOf = new Map(changes.map((change) => [change.id, change.summary]));
      return {
        statements: [
          insertMany(ctx.db, 'undone_changes', done, NOTHING_NEW, [ctx.clusterId, lastLine]),
          ...statementsFor(ctx, plan, undoId),
          ctx.db
            .prepare(
              `DELETE FROM row_changes WHERE change_id IN (SELECT value FROM json_each(?1)) AND ${isDone('?2')}`,
            )
            .bind(JSON.stringify(plan.undone), undoId),
        ],
        refused: new AppError('conflict', 'Something changed just now. Try again.'),
        summary:
          only && others.length === 0
            ? `Undo “${only.summary}”`
            : `Undo ${countOf(plan.undone.length, 'change')} by ${newest.agent}`,
        targetId: newest.id,
        afterwards: () => sweepDeletedFiles(ctx.db, ctx.files, ctx.now),
        result: {
          undone: plan.undone.length,
          kept: plan.kept.map((one) => ({
            id: one.id,
            summary: summaryOf.get(one.id) ?? '',
            why: WHY_KEPT[one.why],
          })),
        },
      };
    },
  }),
];

/** After this, a change is only a line in the log. */
export async function forgetOldNotes(db: D1Database, now: Date): Promise<void> {
  const before = new Date(now.getTime() - UNDO_DAYS * MS_PER_DAY).toISOString();
  await db
    .prepare('DELETE FROM row_changes WHERE change_id IN (SELECT id FROM activity_log WHERE created_at < ?)')
    .bind(before)
    .run();
}
