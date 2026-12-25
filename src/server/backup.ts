import { downloadZip } from 'client-zip';
import type { BackupProgress } from '../shared/records.ts';
import {
  type Bucket,
  type BucketFile,
  BucketProblem,
  MOST_REQUESTS_EACH,
  type OpenBucket,
  openBucket,
} from './bucket.ts';
import type { AccountContext } from './context.ts';
import { type ExportedFile, gatherExport, openStored, safeName } from './export.ts';

/** Small enough that the person watching sees it move, and that one big library can't take every turn. */
export const FILES_PER_RUN = 20;

const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 24 * 60 * MS_PER_MINUTE;
const DAYS_BETWEEN_BACKUPS = 7;
const DAYS_BEFORE_TRYING_AGAIN = 1;
const MS_PER_RUN = 20_000;
/** Cloudflare stops the hourly run after 15 minutes. */
const MS_FOR_EVERYONE = 10 * MS_PER_MINUTE;
/** Longer than a run can take. A run that was cut off can't end its turn, so this does. */
const MS_PER_TURN = 10 * MS_PER_MINUTE;
/** Looking for the note, leaving a new one, checking it, and the records. */
const REQUESTS_BESIDES_FILES = 4 * MOST_REQUESTS_EACH;

/** One file may be too slow to send. Two in a row means that nobody is there. */
const MOST_SILENCES = 2;

const CUT_OFF = 'The last try stopped partway.';

const READ_ME = `This is your ypuf backup.

Files      every receipt, photo, and document, in a folder for each property
Records    one ZIP for each day a backup ran, with your spreadsheets and the complete data file

The newest ZIP has everything up to that day. Its Expenses.csv says where each receipt is in Files.

To put it back into ypuf, open Settings, then Restore a backup, and choose that ZIP.

ypuf only adds to this folder. What you delete in ypuf stays here until you delete it here too.

Please keep this note. If it's gone, ypuf thinks the bucket was emptied and sends everything again.
`;

export type BackupTools = Pick<AccountContext, 'db' | 'files' | 'now' | 'vault' | 'sendToBucket'>;

export interface BackupRow {
  id: string;
  userId: string;
  endpoint: string;
  bucket: string;
  folder: string;
  keyId: string;
  sealedSecretKey: string;
  finishedAt: string | null;
  nextAt: string;
  busyUntil: string | null;
  problem: string | null;
  failures: number;
}

/** A backup that only one run may work on, until it writes down how it went. */
export type Turn = BackupRow & { busyUntil: string };

const BACKUP_COLUMNS = `id, user_id AS userId, endpoint, bucket, folder, key_id AS keyId,
  sealed_secret_key AS sealedSecretKey, finished_at AS finishedAt, next_run_at AS nextAt,
  busy_until AS busyUntil, problem, failures`;

export function findBackup({ db, actor }: Pick<AccountContext, 'db' | 'actor'>): Promise<BackupRow | null> {
  return db
    .prepare(`SELECT ${BACKUP_COLUMNS} FROM backups WHERE user_id = ?`)
    .bind(actor.userId)
    .first<BackupRow>();
}

const after = (now: Date, ms: number) => new Date(now.getTime() + ms).toISOString();
const dayOf = (now: Date) => now.toISOString().slice(0, 10);

export function isRunning({ busyUntil }: Pick<BackupRow, 'busyUntil'>, now: Date): boolean {
  return busyUntil !== null && busyUntil > now.toISOString();
}

/** Never the same twice, so that a new start can't write over what an earlier one left there. */
export async function newFolder(
  { db, now }: Pick<BackupTools, 'db' | 'now'>,
  userId: string,
): Promise<string> {
  const user = await db
    .prepare('SELECT email FROM "user" WHERE id = ?')
    .bind(userId)
    .first<{ email: string }>();
  if (!user) throw new Error(`There is no account ${userId} to back up`);
  return `ypuf/${safeName(user.email)} since ${dayOf(now)} ${crypto.randomUUID().slice(0, 4)}`;
}

/** Finds the backup only while this turn lasts. ?1 is the backup, and ?2 is the turn. */
const MINE = 'id = ?1 AND busy_until = ?2';

const MOST_BYTES_IN_NOTE = 10_000;

const noteIn = (folder: string) => `${folder}/READ ME.txt`;

/** The first thing in the folder. Sending it also proves that the address and the keys work. */
export function leaveNote(bucket: OpenBucket, folder: string): Promise<void> {
  return bucket.putAndCheck({
    path: noteIn(folder),
    body: READ_ME,
    contentType: 'text/plain; charset=utf-8',
  });
}

/** Without its note, the bucket was emptied or made again. A key that may not look gets the benefit of the doubt. */
export async function isStillThere(bucket: OpenBucket, folder: string): Promise<boolean> {
  return (await bucket.has(noteIn(folder))) !== false;
}

/** Whether the key may read what is there. The note always is, so it tells a missing file from a key that can't. */
export async function canRead(bucket: OpenBucket, folder: string): Promise<boolean> {
  const note = await bucket.get(noteIn(folder), MOST_BYTES_IN_NOTE).catch(() => null);
  return note !== null;
}

/**
 * Writes down that it stopped partway before it starts. A run that is cut off can't say so itself, and
 * this way it neither looks finished nor comes first again an hour later.
 */
const takeTurn = (which: string) => `
  UPDATE backups SET busy_until = ?2, next_run_at = ?3, problem = '${CUT_OFF}', failures = failures + 1
  WHERE id = (
    SELECT id FROM backups WHERE (busy_until IS NULL OR busy_until <= ?1) AND ${which}
    ORDER BY failures > 0, next_run_at LIMIT 1
  )
  RETURNING ${BACKUP_COLUMNS}`;

/** Null when a run is already working on it. If the person closes the page, the hourly run goes on from there. */
export function takeTurnOf({ db, now }: BackupTools, userId: string): Promise<Turn | null> {
  const until = after(now, MS_PER_TURN);
  return db.prepare(takeTurn('user_id = ?4')).bind(now.toISOString(), until, until, userId).first<Turn>();
}

interface Run {
  progress: BackupProgress;
  requests: number;
  /** The first changes nothing if the turn was lost, because the bucket was changed or disconnected meanwhile. */
  statements: [D1PreparedStatement, ...D1PreparedStatement[]];
}

/** Filled in along the way, so that what got through still counts when the rest doesn't. */
interface Step {
  requests: number;
  /** File ids, and where each one went. */
  sent: Map<string, string>;
  /** File ids, and why the bucket didn't take them. The backup goes on without those until the next one. */
  refused: Map<string, string>;
  filesWaiting: number;
  isDone: boolean;
  problem: string | null;
}

/** Sends what is new, a step at a time. The records go last, so they never mention a file that isn't there yet. */
export async function continueBackup(
  tools: BackupTools,
  turn: Turn,
  mostRequests = Number.POSITIVE_INFINITY,
): Promise<Run> {
  const step: Step = {
    requests: 0,
    sent: new Map(),
    refused: new Map(),
    filesWaiting: 0,
    isDone: false,
    problem: null,
  };
  try {
    await takeStep(tools, turn, step, mostRequests);
  } catch (error) {
    if (!(error instanceof BucketProblem)) console.error(error);
    step.problem = error instanceof BucketProblem ? error.message : 'Something went wrong on our side.';
  }
  const { requests, isDone, filesWaiting, problem } = step;
  return {
    progress: { isDone, filesWaiting, problem },
    requests,
    statements: writeDown(tools, turn, step),
  };
}

async function takeStep(tools: BackupTools, turn: Turn, step: Step, mostRequests: number): Promise<void> {
  const canSend = (files: number) => step.requests + files * MOST_REQUESTS_EACH <= mostRequests;
  const bucket = openBucket(
    (request) => {
      step.requests += 1;
      return tools.sendToBucket(request);
    },
    await unlock(tools, turn),
  );
  const folder = await findFolder(tools, turn, bucket);
  const known = await loadTried(tools.db, turn.id, step);
  const { files, records } = await gatherExport(tools, turn.userId, { folder, prefix: 'Files/', known });
  const missing = files.filter((file) => !known.has(file.id));
  step.filesWaiting = missing.length;

  const untried = missing.filter((file) => !step.refused.has(file.id));
  await sendFiles(tools.files, bucket, folder, untried.slice(0, FILES_PER_RUN), step, () => canSend(2));

  const refused = missing.filter((file) => step.refused.has(file.id));
  if (step.filesWaiting > refused.length || !canSend(1)) {
    step.filesWaiting -= refused.length;
    return;
  }
  await bucket.put({
    path: `${folder}/Records/${dayOf(tools.now)}.zip`,
    body: await new Response(downloadZip(records).body).arrayBuffer(),
    contentType: 'application/zip',
  });
  step.isDone = true;
  step.problem = aboutRefused(refused, step.refused);
}

async function sendFiles(
  storage: R2Bucket,
  bucket: OpenBucket,
  folder: string,
  files: ExportedFile[],
  step: Step,
  canSendMore: () => boolean,
): Promise<void> {
  const startedAt = Date.now();
  let silences = 0;
  for (const file of files) {
    const isOutOfTime = silences === 0 && Date.now() - startedAt > MS_PER_RUN;
    if (isOutOfTime || !canSendMore()) return;
    try {
      const { path, body, contentType } = await readStored(storage, file);
      await bucket.put({ path: `${folder}/${path}`, body, contentType });
      step.sent.set(file.id, path);
      step.filesWaiting -= 1;
      silences = 0;
    } catch (error) {
      if (!(error instanceof BucketProblem) || error.kind === 'bucket') throw error;
      silences = error.kind === 'silence' ? silences + 1 : 0;
      if (silences === MOST_SILENCES) throw error;
      step.refused.set(file.id, error.message);
    }
  }
}

async function readStored(storage: R2Bucket, file: ExportedFile): Promise<BucketFile> {
  const opened = await openStored(storage, file);
  return 'note' in opened
    ? { path: opened.path, body: opened.note, contentType: 'text/plain; charset=utf-8' }
    : { path: opened.path, body: await opened.stored.arrayBuffer(), contentType: file.contentType };
}

function aboutRefused([first, ...others]: ExportedFile[], reasons: Step['refused']): string | null {
  if (!first) return null;
  const name = first.path.split('/').at(-1);
  const more = others.length > 0 ? ` and ${others.length} more` : '';
  return `"${name}"${more} didn't make it: ${reasons.get(first.id)} Everything else is there.`;
}

export async function unlock(tools: Pick<BackupTools, 'vault'>, backup: BackupRow): Promise<Bucket> {
  const secretKey = await tools.vault.open(backup.sealedSecretKey, backup.userId).catch(() => {
    throw new BucketProblem('bucket', "ypuf can't read the saved key anymore. Connect your bucket again.");
  });
  return { endpoint: backup.endpoint, name: backup.bucket, keyId: backup.keyId, secretKey };
}

/** Starts over in a new folder when the old one is gone, but not while the whole bucket is. */
async function findFolder(tools: BackupTools, turn: Turn, bucket: OpenBucket): Promise<string> {
  if (await isStillThere(bucket, turn.folder)) return turn.folder;
  const folder = await newFolder(tools, turn.userId);
  await leaveNote(bucket, folder);
  await tools.db.batch([
    tools.db.prepare(`UPDATE backups SET folder = ?3 WHERE ${MINE}`).bind(turn.id, turn.busyUntil, folder),
    tools.db
      .prepare(`DELETE FROM backed_up_files WHERE backup_id = (SELECT id FROM backups WHERE ${MINE})`)
      .bind(turn.id, turn.busyUntil),
  ]);
  return folder;
}

/** Where the files are that were sent before. The ones refused earlier in this backup go into the step. */
async function loadTried(db: D1Database, backupId: string, step: Step): Promise<Map<string, string>> {
  const { results } = await db
    .prepare('SELECT file_id AS fileId, path, refusal FROM backed_up_files WHERE backup_id = ?')
    .bind(backupId)
    .all<{ fileId: string; path: string | null; refusal: string | null }>();
  const known = new Map<string, string>();
  for (const { fileId, path, refusal } of results) {
    if (path !== null) known.set(fileId, path);
    if (refusal !== null) step.refused.set(fileId, refusal);
  }
  return known;
}

function writeDown({ db, now }: BackupTools, turn: Turn, step: Step): Run['statements'] {
  const { isDone, problem } = step;
  const isToBeContinued = !isDone && problem === null;
  const days = problem !== null ? DAYS_BEFORE_TRYING_AGAIN : isDone ? DAYS_BETWEEN_BACKUPS : 0;
  const failures = problem !== null ? turn.failures : isDone ? 0 : turn.failures - 1;
  const mine = (sql: string) => db.prepare(sql).bind(turn.id, turn.busyUntil);
  const tried = [
    ...[...step.sent].map(([fileId, path]) => ({ fileId, path })),
    ...(isToBeContinued ? [...step.refused].map(([fileId, refusal]) => ({ fileId, refusal })) : []),
  ];
  return [
    db
      .prepare(
        `UPDATE backups SET next_run_at = ?3, finished_at = COALESCE(?4, finished_at), problem = ?5, failures = ?6
         WHERE ${MINE}`,
      )
      .bind(
        turn.id,
        turn.busyUntil,
        after(now, days * MS_PER_DAY),
        isDone ? now.toISOString() : null,
        problem,
        failures,
      ),
    ...(isToBeContinued
      ? []
      : [
          mine(
            `DELETE FROM backed_up_files
             WHERE refusal IS NOT NULL AND backup_id = (SELECT id FROM backups WHERE ${MINE})`,
          ),
        ]),
    db
      .prepare(
        `INSERT INTO backed_up_files (backup_id, file_id, path, refusal)
         SELECT ?1, value ->> '$.fileId', value ->> '$.path', value ->> '$.refusal'
         FROM json_each(?3) WHERE EXISTS (SELECT 1 FROM backups WHERE ${MINE}) ON CONFLICT DO NOTHING`,
      )
      .bind(turn.id, turn.busyUntil, JSON.stringify(tried)),
    mine(`UPDATE backups SET busy_until = NULL WHERE ${MINE}`),
  ];
}

/** Runs every hour, until everyone who is due had a turn or the requests run out. */
export async function backUpWhoeverIsDue(tools: BackupTools, mostRequests: number): Promise<void> {
  const { db, now } = tools;
  const startedAt = Date.now();
  let requestsLeft = mostRequests;
  while (requestsLeft >= REQUESTS_BESIDES_FILES && Date.now() - startedAt < MS_FOR_EVERYONE) {
    const turn = await db
      .prepare(takeTurn('next_run_at <= ?1'))
      .bind(
        now.toISOString(),
        after(now, MS_FOR_EVERYONE + MS_PER_TURN),
        after(now, DAYS_BEFORE_TRYING_AGAIN * MS_PER_DAY),
      )
      .first<Turn>();
    if (!turn) return;
    const { requests, statements } = await continueBackup(tools, turn, requestsLeft);
    requestsLeft -= requests;
    await db.batch(statements);
  }
}
