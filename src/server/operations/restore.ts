import { z } from 'zod';
import type { BackupLook, FilesToCome } from '../../shared/records.ts';
import { FIRST_CLUSTER_NAME, hasRoomForProperties } from '../accounts.ts';
import { findBackup } from '../backup.ts';
import type { AccountContext } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import { CLUSTER_TABLES } from '../export.ts';
import { accountChange, accountRead } from '../operation.ts';
import { COMING_FROM } from '../restore/files.ts';
import { type BackupInput, backupInput, type Plan, planRestore } from '../restore/plan.ts';
import { countOf, insertInParts, insertMany, type Row } from './sql.ts';

const nothing = z.strictObject({});

const nothingMissing = () => new AppError('conflict', 'Everything in this backup is already in ypuf.');

function look({ state, rentals, rows, files, stickersToPrint, stopsReminders, problem }: Plan): BackupLook {
  const count = (table: 'leases' | 'expenses' | 'repairs') => rows.get(table)?.length ?? 0;
  return {
    state,
    rentals,
    leases: count('leases'),
    expenses: count('expenses'),
    repairs: count('repairs'),
    files: files.length,
    stickersToPrint,
    stopsReminders,
    problem: problem?.message ?? null,
  };
}

/** The first statement does nothing without room for the rentals, and `where` keeps the others from going on alone. */
function firstStep(
  { db, actor, settings, now }: AccountContext,
  { state, rows }: Plan,
  { cluster }: BackupInput,
): { first: D1PreparedStatement; where: string; proof: string } {
  const properties = rows.get('properties') ?? [];
  if (state === 'gone') {
    return {
      first: db
        .prepare(
          `INSERT INTO clusters (id, name, created_at) SELECT ?1, ?2, ?3
           WHERE NOT EXISTS (SELECT 1 FROM clusters WHERE id = ?1) AND ${hasRoomForProperties('?4', '?5', '?6')}`,
        )
        .bind(
          cluster.id,
          cluster.name,
          cluster.created_at ?? now.toISOString(),
          actor.userId,
          properties.length,
          settings.propertyLimit,
        ),
      where: 'EXISTS (SELECT 1 FROM clusters WHERE id = ?2)',
      proof: cluster.id,
    };
  }
  return {
    first: insertMany(db, 'properties', properties, hasRoomForProperties('?2', '?3', '?4'), [
      actor.userId,
      properties.length,
      settings.propertyLimit,
    ]),
    where: 'EXISTS (SELECT 1 FROM properties WHERE id = ?2)',
    proof: String(properties[0]?.id),
  };
}

/** Ties the bank statement's lines to their rent and expenses again, unless someone sorted them meanwhile. */
function relinkBank(db: D1Database, clusterId: string, links: Row[]): D1PreparedStatement[] {
  if (links.length === 0) return [];
  return [
    db
      .prepare(
        `UPDATE bank_lines SET (rent_entry_id, expense_id) = (
           SELECT (SELECT id FROM rent_entries WHERE id = value ->> '$.rent_entry_id' AND cluster_id = ?2),
                  (SELECT id FROM expenses WHERE id = value ->> '$.expense_id' AND cluster_id = ?2)
           FROM json_each(?1) WHERE value ->> '$.id' = bank_lines.id)
         WHERE cluster_id = ?2 AND rent_entry_id IS NULL AND expense_id IS NULL AND is_ignored = 0
           AND id IN (SELECT value ->> '$.id' FROM json_each(?1))`,
      )
      .bind(JSON.stringify(links), clusterId),
  ];
}

/** Everyone starts with an empty cluster. Someone who starts over from a backup has no use for it. */
function dropUnusedFirstCluster(
  { db, actor }: AccountContext,
  { state }: Plan,
  clusterId: string,
): D1PreparedStatement[] {
  if (state !== 'gone') return [];
  const used = [...CLUSTER_TABLES, 'inboxes', 'files_to_come'].map(
    (table) => `NOT EXISTS (SELECT 1 FROM ${table} WHERE cluster_id = clusters.id)`,
  );
  return [
    db
      .prepare(
        `DELETE FROM clusters WHERE name = ?1 AND id <> ?2
           AND (SELECT group_concat(user_id) FROM memberships WHERE cluster_id = clusters.id) = ?3
           AND ${used.join(' AND ')}`,
      )
      .bind(FIRST_CLUSTER_NAME, clusterId, actor.userId),
  ];
}

function summaryOf({ state, rows }: Plan, { cluster }: BackupInput): string {
  const properties = rows.get('properties') ?? [];
  const [only] = properties;
  if (state === 'gone') {
    return `Put back the cluster ${cluster.name} from a backup, with ${countOf(properties.length, 'property', 'properties')}`;
  }
  return properties.length === 1
    ? `Put back ${only?.street}, ${only?.city} from a backup`
    : `Put back ${properties.length} properties from a backup`;
}

export const restoreOperations = [
  accountRead({
    name: 'look_at_backup',
    description: 'What putting back one cluster of a backup would add. Changes nothing.',
    input: backupInput,
    access: 'person',
    read: async (ctx, input): Promise<BackupLook> => look(await planRestore(ctx, input)),
  }),

  accountChange({
    name: 'restore_backup',
    description:
      'Put back what is missing from one cluster of a backup: the whole cluster, or the properties that are gone from it. What is there now stays as it is. The files follow one at a time.',
    input: backupInput,
    access: 'person',
    async change(ctx, input) {
      const { db, actor, now } = ctx;
      const plan = await planRestore(ctx, input);
      const { state, rows, files, bankLinks, problem } = plan;
      if (state === 'not_yours') {
        throw new AppError(
          'forbidden',
          'This belongs to a cluster that someone else runs. They can put it back.',
        );
      }
      if (state === 'here' && !rows.get('properties')?.length) throw nothingMissing();
      if (problem) throw problem;
      const clusterId = input.cluster.id;
      const { first, where, proof } = firstStep(ctx, plan, input);
      const others = [...rows].filter(([table]) => state === 'gone' || table !== 'properties');
      return {
        statements: [
          first,
          ...(state === 'gone'
            ? [
                db
                  .prepare(
                    `INSERT INTO memberships (cluster_id, user_id, role, created_at)
                     SELECT id, ?2, 'admin', ?3 FROM clusters WHERE id = ?1`,
                  )
                  .bind(clusterId, actor.userId, now.toISOString()),
              ]
            : []),
          ...others.flatMap(([table, tableRows]) => insertInParts(db, table, tableRows, where, [proof])),
          ...insertInParts(db, 'files_to_come', files, where, [proof]),
          db
            .prepare(
              'DELETE FROM deleted_files WHERE id IN (SELECT id FROM files_to_come WHERE account_id = ? AND cluster_id = ?)',
            )
            .bind(actor.userId, clusterId),
          ...relinkBank(db, clusterId, bankLinks),
          ...(plan.stopsReminders
            ? [db.prepare('UPDATE house_rules SET reminder_days = NULL WHERE cluster_id = ?').bind(clusterId)]
            : []),
          ...dropUnusedFirstCluster(ctx, plan, clusterId),
        ],
        refused: nothingMissing(),
        summary: summaryOf(plan, input),
        targetId: clusterId,
        logClusterId: clusterId,
        result: { id: clusterId },
      };
    },
  }),

  accountRead({
    name: 'list_files_to_come',
    description: 'Files of a restored backup whose records are back and whose bytes are not.',
    input: nothing,
    access: 'person',
    async read(ctx): Promise<FilesToCome> {
      const { results } = await ctx.db
        .prepare(`SELECT c.id, c.path, c.folder ${COMING_FROM} ORDER BY c.created_at, c.rowid`)
        .bind(ctx.actor.userId)
        .all<{ id: string; path: string; folder: string | null }>();
      const hasFolder = results.some(({ folder }) => folder !== null);
      return {
        files: results.map(({ id, path }) => ({ id, path })),
        isInBucket: hasFolder,
        canFetch: hasFolder && (await findBackup(ctx)) !== null,
      };
    },
  }),

  accountChange({
    name: 'forget_files_to_come',
    description: 'Go on without the files of a restored backup that have not come.',
    input: nothing,
    access: 'person',
    async change(ctx) {
      const { userId } = ctx.actor;
      const count = await ctx.db
        .prepare('SELECT count(*) AS count FROM files_to_come WHERE account_id = ?')
        .bind(userId)
        .first<number>('count');
      return {
        statements: [ctx.db.prepare('DELETE FROM files_to_come WHERE account_id = ?').bind(userId)],
        refused: notFound('file'),
        summary: `Go on without ${countOf(count ?? 0, 'file')} from a backup`,
        targetId: userId,
        result: { forgotten: true },
      };
    },
  }),
];
