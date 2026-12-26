import { z } from 'zod';
import type { LabelRead } from '../../shared/equipment.ts';
import type { ReceiptRead, ReceiptReading } from '../../shared/receipt-reading.ts';
import type { AccountContext, ClusterContext } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import type { ContentType } from '../files.ts';
import { accountChange, accountRead, type Change, clusterChange } from '../operation.ts';
import type { Receipt } from '../receipt-reader.ts';
import { UNLIMITED } from '../settings.ts';
import { id } from './fields.ts';
import { clusterOf } from './sql.ts';

const monthOf = (now: Date): string => now.toISOString().slice(0, 7);

interface Answer {
  /** Null when they only had a lease read, and said nothing about their receipts. */
  isOn: number | null;
  month: string;
  used: number;
}

function answerOf({ db, actor }: AccountContext): Promise<Answer | null> {
  return db
    .prepare('SELECT is_on AS isOn, month, used FROM receipt_reading WHERE user_id = ?')
    .bind(actor.userId)
    .first<Answer>();
}

/** One statement, so that many at once can't get past the limit. */
async function takeOne(ctx: AccountContext): Promise<void> {
  const taken = await ctx.db
    .prepare(
      `UPDATE receipt_reading SET used = CASE month WHEN ?2 THEN used + 1 ELSE 1 END, month = ?2
       WHERE user_id = ?1 AND is_on = 1 AND ?3 > CASE month WHEN ?2 THEN used ELSE 0 END`,
    )
    .bind(ctx.actor.userId, monthOf(ctx.now), ctx.settings.receiptReadsPerMonth)
    .run();
  if (taken.meta.changes > 0) return;
  if ((await answerOf(ctx))?.isOn !== 1) {
    throw new AppError('forbidden', 'Turn on receipt reading in Settings first.');
  }
  throw new AppError(
    'limit_reached',
    'ypuf has read all the receipts it can for you this month. It goes on next month.',
  );
}

const USED_UP = 'ypuf has read all it can for you this month. It goes on next month.';

/** Whoever asks for one lease to be read has said yes to that one, whatever they said about their receipts. */
export async function takeOneForLease({ db, actor, now, settings }: AccountContext): Promise<void> {
  const taken = await db
    .prepare(
      `INSERT INTO receipt_reading (user_id, is_on, month, used) SELECT ?1, NULL, ?2, 1 WHERE ?3 > 0
       ON CONFLICT (user_id) DO UPDATE SET used = CASE month WHEN ?2 THEN used + 1 ELSE 1 END, month = ?2
       WHERE ?3 > CASE month WHEN ?2 THEN used ELSE 0 END`,
    )
    .bind(actor.userId, monthOf(now), settings.receiptReadsPerMonth)
    .run();
  if (taken.meta.changes === 0) throw new AppError('limit_reached', USED_UP);
}

export async function giveBack({ db, actor, now }: AccountContext): Promise<void> {
  await db
    .prepare('UPDATE receipt_reading SET used = used - 1 WHERE user_id = ? AND month = ? AND used > 0')
    .bind(actor.userId, monthOf(now))
    .run();
}

interface ReadableFile {
  kind: string;
  contentType: ContentType;
  readJson: string | null;
  /** What whoever added it answered. Null when they haven't. */
  theirAnswer: number | null;
}

async function findFile({ db, clusterId }: ClusterContext, fileId: string): Promise<ReadableFile> {
  const file = await db
    .prepare(
      `SELECT f.kind, f.content_type AS contentType, f.read_json AS readJson, r.is_on AS theirAnswer
       FROM files f LEFT JOIN receipt_reading r ON r.user_id = f.account_id
       WHERE f.id = ? AND f.cluster_id = ?`,
    )
    .bind(fileId, clusterId)
    .first<ReadableFile>();
  if (!file) throw notFound('file');
  return file;
}

type Read = ReceiptRead | LabelRead;

interface Reading<Found extends Read> {
  /** Null when this install has no key for it. */
  reader: ((picture: Receipt) => Promise<Found>) | null;
  fileKind: 'receipt' | 'photo';
  /** What to say about any other kind of file. */
  wrongKind: string;
}

async function read<Found extends Read>(
  ctx: ClusterContext,
  fileId: string,
  { reader, fileKind, wrongKind }: Reading<Found>,
): Promise<Found> {
  if (!reader) throw new AppError('unavailable', 'This ypuf isn’t set up to read receipts.');
  const { kind, contentType, readJson, theirAnswer } = await findFile(ctx, fileId);
  if (kind !== fileKind) throw new AppError('invalid_input', wrongKind);
  if (readJson !== null) return JSON.parse(readJson) as Found;
  if (theirAnswer === 0) {
    throw new AppError('forbidden', 'Whoever added this doesn’t want it read. You can type it in.');
  }
  const stored = await ctx.files.get(fileId);
  if (!stored) throw new Error(`File ${fileId} is in the database but not in storage`);

  await takeOne(ctx);
  try {
    const bytes = await stored.arrayBuffer();
    const found = await reader({ bytes, contentType, today: ctx.now.toISOString().slice(0, 10) });
    if (found.problem === 'too_long') await giveBack(ctx);
    return found;
  } catch (error) {
    console.error('A receipt could not be read', error);
    await giveBack(ctx);
    throw new AppError('unavailable', 'ypuf can’t read this right now. You can type it in.');
  }
}

/** With the file, so that it isn't sent out again. */
const keep = <Found extends Read>(ctx: ClusterContext, fileId: string, found: Found): Change<Found> => ({
  statements: [
    ctx.db
      .prepare('UPDATE files SET read_json = ? WHERE id = ? AND cluster_id = ?')
      .bind(JSON.stringify(found), fileId, ctx.clusterId),
  ],
  refused: notFound('file'),
  summary: null,
  targetId: fileId,
  result: found,
});

/** The same as `read_receipt`, for whoever added it and said yes to that, while nobody is looking. */
export async function readInBackground(ctx: ClusterContext, fileId: string): Promise<ReceiptRead> {
  const found = await read(ctx, fileId, {
    reader: ctx.readReceipt,
    fileKind: 'receipt',
    wrongKind: 'ypuf only reads receipts.',
  });
  await ctx.db.batch(keep(ctx, fileId, found).statements);
  return found;
}

export const receiptReadingOperations = [
  accountRead({
    name: 'get_receipt_reading',
    description: 'Whether ypuf reads this person’s new receipts, and how many more this month.',
    input: z.strictObject({}),
    access: 'person',
    async read(ctx): Promise<{ reading: ReceiptReading | null }> {
      if (!ctx.readReceipt) return { reading: null };
      const { receiptReadsPerMonth: limit } = ctx.settings;
      const answer = await answerOf(ctx);
      const used = answer?.month === monthOf(ctx.now) ? answer.used : 0;
      return {
        reading: {
          isOn: answer?.isOn == null ? null : answer.isOn === 1,
          left: limit === UNLIMITED ? null : Math.max(0, limit - used),
          perMonth: limit === UNLIMITED ? null : limit,
        },
      };
    },
  }),

  accountChange({
    name: 'set_receipt_reading',
    description: 'Let ypuf send new receipts to Claude, which reads them and fills in the form. Or stop it.',
    input: z.strictObject({ isOn: z.boolean() }),
    access: 'person',
    async change(ctx, { isOn }) {
      const { userId } = ctx.actor;
      return {
        statements: [
          ctx.db
            .prepare(
              `INSERT INTO receipt_reading (user_id, is_on, month) VALUES (?1, ?2, ?3)
               ON CONFLICT (user_id) DO UPDATE SET is_on = ?2`,
            )
            .bind(userId, Number(isOn), monthOf(ctx.now)),
        ],
        refused: notFound('account'),
        summary: isOn ? 'Turn on receipt reading' : 'Turn off receipt reading',
        targetId: userId,
        result: { isOn },
      };
    },
  }),

  clusterChange({
    name: 'read_receipt',
    description: 'Have Claude read a receipt, to fill in the form with what it says.',
    input: z.strictObject({ fileId: id }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'files', input.fileId),
    access: 'person',
    async change(ctx, { fileId }) {
      const found = await read(ctx, fileId, {
        reader: ctx.readReceipt,
        fileKind: 'receipt',
        wrongKind: 'ypuf only reads receipts.',
      });
      return keep(ctx, fileId, found);
    },
  }),

  clusterChange({
    name: 'read_label',
    description:
      'Have Claude read a photo of the label on an appliance. It fills in the form with what it says, also for a water heater or an AC.',
    input: z.strictObject({ fileId: id }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'files', input.fileId),
    access: 'person',
    async change(ctx, { fileId }) {
      const found = await read(ctx, fileId, {
        reader: ctx.readLabel,
        fileKind: 'photo',
        wrongKind: 'Take a photo of the label.',
      });
      return keep(ctx, fileId, found);
    },
  }),
];
