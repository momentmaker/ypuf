import { z } from 'zod';
import { dayOf } from '../../shared/format.ts';
import { inEnglish } from '../../shared/own-papers.ts';
import type { PaperPhoto } from '../../shared/papers/paper.ts';
import { photosIn, type WalkedRoom, walkPaper } from '../../shared/papers/walk.ts';
import { HOME_TIME_ZONE } from '../../shared/report.ts';
import { SIGNING_LIFETIME_DAYS, signersOf } from '../../shared/signing.ts';
import type { ClusterContext } from '../context.ts';
import { AppError } from '../errors.ts';
import { clusterChange } from '../operation.ts';
import { expiryFrom } from '../signing.ts';
import { id } from './fields.ts';
import { dayFor, findLease, leaseClusterOf, tenantsOf } from './leases.ts';
import { factsAbout } from './papers.ts';
import { sendOut, withEmails } from './sending.ts';
import { emails } from './signing.ts';

/** Enough for a big house. More would make a PDF that some email programs refuse. */
const MOST_PHOTOS = 80;

interface PhotoRow {
  id: string;
  room: string;
  takenOn: string | null;
  createdAt: string;
}

const wordsFor = ({ takenOn, createdAt }: PhotoRow): string =>
  takenOn === null ? `Added ${inEnglish(dayOf(createdAt, HOME_TIME_ZONE))}` : `Taken ${inEnglish(takenOn)}`;

/** In the order that somebody walked through them. */
async function roomsAtMoveIn({ db }: ClusterContext, leaseId: string): Promise<WalkedRoom[]> {
  const [noted, taken] = await db.batch([
    db
      .prepare("SELECT room, note FROM condition_notes WHERE lease_id = ? AND moment = 'in' ORDER BY rowid")
      .bind(leaseId),
    db
      .prepare(
        `SELECT id, room, taken_on AS takenOn, created_at AS createdAt FROM files
         WHERE lease_id = ? AND moment = 'in' AND room IS NOT NULL AND content_type LIKE 'image/%'
         ORDER BY created_at, rowid`,
      )
      .bind(leaseId),
  ]);
  const notes = (noted?.results ?? []) as { room: string; note: string }[];
  const photos = (taken?.results ?? []) as unknown as PhotoRow[];
  return [...new Set([...notes, ...photos].map(({ room }) => room))].map((room) => ({
    room,
    note: notes.find((one) => one.room === room)?.note ?? null,
    photos: photos
      .filter((photo) => photo.room === room)
      .map((photo): PaperPhoto => ({ id: photo.id, words: wordsFor(photo) })),
  }));
}

export const walkThroughOperations = [
  clusterChange({
    name: 'send_walk_through',
    description:
      'Send the move-in photos and notes to the tenants to sign. Each gets a link by email, adds what is missing, and signs. The landlord signs last, and then everyone gets a PDF with the photos. Write the notes with note_condition and add the photos with create_upload first.',
    input: z.strictObject({
      leaseId: id,
      emails: emails
        .optional()
        .describe('Only for addresses that differ from the ones on the lease, by name'),
    }),
    role: 'manager',
    findCluster: (db, input) => leaseClusterOf(db, input.leaseId),
    access: 'approval',
    async change(ctx, { leaseId, emails: typed = {} }) {
      const lease = await findLease(ctx, leaseId);
      const rooms = await roomsAtMoveIn(ctx, leaseId);
      if (rooms.length === 0) {
        throw new AppError('invalid_input', 'Add a photo or a note of at least one room first.');
      }
      const { landlords, address } = await factsAbout(ctx, null, { leaseId }, dayFor(ctx, undefined));
      const tenants = tenantsOf(lease);
      const content = walkPaper({
        address,
        tenants: tenants.map(({ name }) => name),
        landlord: landlords[0] ?? '',
        startsOn: lease.startsOn,
        rooms,
      });
      if (photosIn(content).length > MOST_PHOTOS) {
        throw new AppError(
          'invalid_input',
          `Up to ${MOST_PHOTOS} photos fit on one paper. Delete the ones that show the same thing.`,
        );
      }
      const onLease = Object.fromEntries(tenants.map(({ name, email }) => [name, email ?? '']));
      const signers = withEmails(signersOf(content), { ...onLease, ...typed });
      await ctx.drawPaper(content, [], { needsPhotos: true });
      return sendOut(ctx, {
        operation: 'send_walk_through',
        paper: 'walk',
        content,
        signers,
        propertyId: lease.propertyId,
        leaseId,
        terms: null,
        expiresAt: expiryFrom(ctx.now, SIGNING_LIFETIME_DAYS),
      });
    },
  }),
];
