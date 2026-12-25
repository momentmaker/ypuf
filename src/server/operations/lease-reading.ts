import { z } from 'zod';
import { type LeaseRead, MOST_LEASE_PAGES, MOST_LEASE_PHOTOS } from '../../shared/lease-reading.ts';
import type { ClusterContext } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import type { ContentType } from '../files.ts';
import { clusterRead } from '../operation.ts';
import type { Picture } from '../picture-reader.ts';
import { id } from './fields.ts';
import { giveBack, takeOneForLease } from './receipt-reading.ts';
import { clusterOf } from './sql.ts';

interface LeaseFile {
  id: string;
  contentType: ContentType;
  /** Somebody else added it, and doesn't want theirs read. */
  isRefused: number;
}

/** In the order that they were asked for, which is the order of the pages. */
async function findFiles({ db, clusterId, actor }: ClusterContext, fileIds: string[]): Promise<LeaseFile[]> {
  const { results } = await db
    .prepare(
      `SELECT f.id, f.content_type AS contentType,
              r.is_on IS 0 AND f.account_id IS NOT ?3 AS isRefused
       FROM files f LEFT JOIN receipt_reading r ON r.user_id = f.account_id
       WHERE f.cluster_id = ?1 AND f.id IN (SELECT value FROM json_each(?2))`,
    )
    .bind(clusterId, JSON.stringify(fileIds), actor.userId)
    .all<LeaseFile>();
  const files = fileIds.flatMap((fileId) => results.find((file) => file.id === fileId) ?? []);
  if (files.length < fileIds.length) throw notFound('file');
  if (files.some(({ isRefused }) => isRefused === 1)) {
    throw new AppError('forbidden', 'Whoever added this doesn’t want it read. You can type it in.');
  }
  const pdfs = files.filter(({ contentType }) => contentType === 'application/pdf');
  if (pdfs.length > 0 && files.length > 1) {
    throw new AppError('invalid_input', 'Add one PDF, or photos of the pages.');
  }
  return files;
}

async function pagesOf(
  { files: storage, ownPdf }: ClusterContext,
  files: LeaseFile[],
): Promise<{ pages: Picture[]; leftOut: number }> {
  const pages: Picture[] = [];
  let leftOut = 0;
  for (const { id: fileId, contentType } of files) {
    const stored = await storage.get(fileId);
    if (!stored) throw new Error(`File ${fileId} is in the database but not in storage`);
    const bytes = await stored.arrayBuffer();
    if (contentType === 'application/pdf') {
      const pdf = await ownPdf.forReading(new Uint8Array(bytes), MOST_LEASE_PAGES);
      leftOut += pdf.leftOut;
      pages.push({ bytes: pdf.bytes.slice().buffer, contentType });
    } else {
      pages.push({ bytes, contentType });
    }
  }
  return { pages, leftOut };
}

export const leaseReadingOperations = [
  clusterRead({
    name: 'read_lease',
    description:
      'Have Claude read a signed lease, one PDF or photos of its pages in order, to fill in the form with what it says.',
    input: z.strictObject({ fileIds: z.array(id).min(1).max(MOST_LEASE_PHOTOS) }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'files', input.fileIds[0] ?? ''),
    access: 'person',
    async read(ctx, { fileIds }): Promise<LeaseRead> {
      if (!ctx.readLease) throw new AppError('unavailable', 'This ypuf isn’t set up to read leases.');
      const { pages, leftOut } = await pagesOf(ctx, await findFiles(ctx, fileIds));
      await takeOneForLease(ctx);
      try {
        const found = await ctx.readLease({ pages, leftOut, today: ctx.now.toISOString().slice(0, 10) });
        if (found.problem === 'too_long') await giveBack(ctx);
        return found;
      } catch (error) {
        console.error('A lease could not be read', error);
        await giveBack(ctx);
        throw new AppError('unavailable', 'ypuf can’t read this right now. You can type it in.');
      }
    },
  }),
];
