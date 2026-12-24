import { z } from 'zod';
import { endpointOf } from '../../shared/bucket-address.ts';
import type { Backup, BackupProgress } from '../../shared/records.ts';
import {
  BACKUP_COLUMNS,
  type BackupRow,
  continueBackup,
  isRunning,
  isStillThere,
  leaveNote,
  newFolder,
  takeTurnOf,
} from '../backup.ts';
import { type Bucket, BucketProblem, openBucket } from '../bucket.ts';
import type { AccountContext } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import { accountChange, accountRead } from '../operation.ts';
import { line } from './fields.ts';

const nothing = z.strictObject({});

function findBackup(ctx: AccountContext): Promise<BackupRow | null> {
  return ctx.db
    .prepare(`SELECT ${BACKUP_COLUMNS} FROM backups WHERE user_id = ?`)
    .bind(ctx.actor.userId)
    .first<BackupRow>();
}

/** Goes on in the same folder when this is the same bucket and the backup is still in it. */
async function findPlace(
  ctx: AccountContext,
  bucket: Bucket,
  current: BackupRow | null,
): Promise<{ id: string; folder: string }> {
  const opened = openBucket(ctx.sendToBucket, bucket);
  const isSameBucket = current?.endpoint === bucket.endpoint && current.bucket === bucket.name;
  if (isSameBucket && isRunning(current, ctx.now)) {
    throw new AppError('conflict', 'A backup is running. Try again in a few minutes.');
  }
  try {
    const { id, folder } =
      isSameBucket && (await isStillThere(opened, current.folder))
        ? current
        : { id: crypto.randomUUID(), folder: await newFolder(ctx, ctx.actor.userId) };
    await leaveNote(opened, folder);
    return { id, folder };
  } catch (error) {
    throw error instanceof BucketProblem ? new AppError('invalid_input', error.message) : error;
  }
}

export const backupOperations = [
  accountRead({
    name: 'get_backup',
    description:
      "Where the person's automatic weekly backup goes, when it last finished, and what went wrong if it failed. Null when they have not set one up. They set it up themselves on the ypuf website, at /backup.",
    input: nothing,
    async read(ctx): Promise<{ backup: Backup | null }> {
      const row = await findBackup(ctx);
      if (!row) return { backup: null };
      const counts = await ctx.db
        .prepare(
          `SELECT (SELECT count(path) FROM backed_up_files WHERE backup_id = ?1) AS filesSent,
                  (SELECT count(*) FROM files f JOIN memberships m ON m.cluster_id = f.cluster_id AND m.user_id = ?2
                   WHERE f.id NOT IN (SELECT file_id FROM backed_up_files WHERE backup_id = ?1)) AS filesWaiting`,
        )
        .bind(row.id, row.userId)
        .first<Pick<Backup, 'filesSent' | 'filesWaiting'>>();
      if (!counts) throw new Error('Counting backed up files returned nothing');
      const { endpoint: address, bucket, folder, finishedAt, nextAt } = row;
      const isBusy = isRunning(row, ctx.now);
      const problem = isBusy ? null : row.problem;
      return {
        backup: { address, bucket, folder, finishedAt, nextAt, isRunning: isBusy, ...counts, problem },
      };
    },
  }),

  accountChange({
    name: 'connect_backup',
    description: "Send a weekly backup of everything to the person's own storage bucket.",
    input: z.strictObject({
      address: line(500),
      bucket: line(100).regex(/^[\w.-]+$/, 'A bucket name has only letters, numbers, dots, and dashes'),
      keyId: line(300),
      secretKey: line(300),
    }),
    access: 'person',
    async change(ctx, { address, bucket, keyId, secretKey }) {
      if (ctx.settings.isDemo) {
        throw new AppError('forbidden', 'The demo keeps no backups, so please don’t enter a real key here.');
      }
      const { userId } = ctx.actor;
      const isLocalAllowed = new URL(ctx.settings.appUrl).hostname === 'localhost';
      const endpoint = endpointOf(address, bucket, { isLocalAllowed });
      if (endpoint === null) {
        throw new AppError(
          'invalid_input',
          "That isn't the address of a storage bucket. It looks like https://s3.us-east-2.amazonaws.com.",
        );
      }
      const place = { endpoint, name: bucket, keyId, secretKey };
      const { id, folder } = await findPlace(ctx, place, await findBackup(ctx));
      const sealed = await ctx.vault.seal(secretKey, userId);
      return {
        statements: [
          ctx.db
            .prepare(
              `INSERT INTO backups (id, user_id, endpoint, bucket, folder, key_id, sealed_secret_key, next_run_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT (id) DO UPDATE SET key_id = excluded.key_id, next_run_at = excluded.next_run_at,
                 sealed_secret_key = excluded.sealed_secret_key, problem = NULL, failures = 0`,
            )
            .bind(id, userId, endpoint, bucket, folder, keyId, sealed, ctx.now.toISOString()),
          ctx.db.prepare('DELETE FROM backups WHERE user_id = ? AND id <> ?').bind(userId, id),
        ],
        refused: notFound('account'),
        summary: `Connect the backup bucket ${bucket}`,
        targetId: id,
        result: { id },
      };
    },
  }),

  accountChange({
    name: 'run_backup',
    description:
      "Back up now instead of waiting for the weekly one: sends what is new to the person's own bucket. It works in steps, so call it again until isDone is true or it reports a problem.",
    input: nothing,
    access: 'write',
    async change(ctx) {
      const turn = await takeTurnOf(ctx, ctx.actor.userId);
      if (!turn) {
        if (await findBackup(ctx)) {
          throw new AppError('conflict', 'A backup is already running. Look again in a few minutes.');
        }
        const { href } = new URL('/backup', ctx.settings.appUrl);
        throw new AppError('not_found', `There is no backup yet. Set it up at ${href}.`);
      }
      const { progress, statements } = await continueBackup(ctx, turn);
      return {
        statements,
        refused: new AppError('conflict', 'The bucket was changed while this ran. Start again.'),
        summary: progress.isDone && progress.problem === null ? `Back up everything to ${turn.bucket}` : null,
        targetId: turn.id,
        result: progress satisfies BackupProgress,
      };
    },
  }),

  accountChange({
    name: 'disconnect_backup',
    description: 'Stop the automatic backup and forget the bucket and its key.',
    input: nothing,
    access: 'person',
    async change(ctx) {
      const refused = notFound('backup');
      const backup = await findBackup(ctx);
      if (!backup) throw refused;
      return {
        statements: [ctx.db.prepare('DELETE FROM backups WHERE user_id = ?').bind(ctx.actor.userId)],
        refused,
        summary: `Disconnect the backup bucket ${backup.bucket}`,
        targetId: backup.id,
        result: { disconnected: true },
      };
    },
  }),
];
