import { z } from 'zod';
import { dayOf } from '../../shared/format.ts';
import { inEnglish } from '../../shared/own-papers.ts';
import type { PaperPhoto } from '../../shared/papers/paper.ts';
import { photosIn, type WalkedRoom, walkPaper } from '../../shared/papers/walk.ts';
import { HOME_TIME_ZONE } from '../../shared/report.ts';
import { SIGNING_LIFETIME_DAYS, signersOf } from '../../shared/signing.ts';
import type { ClusterContext } from '../context.ts';
import { AppError } from '../errors.ts';
import { clusterChange, clusterRead } from '../operation.ts';
import { expiryFrom, readPhotoOn } from '../signing.ts';
import { id } from './fields.ts';
import { dayFor, findLease, leaseClusterOf, tenantsOf } from './leases.ts';
import { factsAbout } from './papers.ts';
import { sendOut, withEmails } from './sending.ts';
import { emails, requireSigning } from './signing.ts';
import { clusterOf } from './sql.ts';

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

const input = z.strictObject({
  leaseId: id,
  emails: emails.optional().describe('Only for addresses that differ from the ones on the lease, by name'),
});

export type WalkThroughInput = z.infer<typeof input>;

const sameName = (one: string, other: string): boolean =>
  one.trim().toLowerCase() === other.trim().toLowerCase();

/** The paper, and where it goes: the addresses on the lease, unless somebody said another one. */
export async function writeWalk(ctx: ClusterContext, { leaseId, emails: typed = {} }: WalkThroughInput) {
  const lease = await findLease(ctx, leaseId);
  const tenants = tenantsOf(lease);
  const stranger = Object.keys(typed).find((name) => !tenants.some((tenant) => sameName(tenant.name, name)));
  if (stranger !== undefined) {
    throw new AppError(
      'invalid_input',
      `“${stranger}” isn’t on this lease. Use the full name from the lease.`,
    );
  }
  const rooms = await roomsAtMoveIn(ctx, leaseId);
  if (rooms.length === 0) {
    throw new AppError('invalid_input', 'Add a photo or a note of at least one room first.');
  }
  const { landlords, address } = await factsAbout(ctx, null, { leaseId }, dayFor(ctx, undefined));
  const content = walkPaper({
    address,
    tenants: tenants.map(({ name }) => name),
    landlord: landlords[0] ?? '',
    startsOn: lease.startsOn,
    rooms,
  });
  const addresses = Object.fromEntries(
    tenants.map(({ name, email }) => {
      const other = Object.entries(typed).find(([typedName]) => sameName(typedName, name))?.[1];
      return [name, other || (email ?? '')];
    }),
  );
  return { lease, content, emails: addresses };
}

export const walkThroughOperations = [
  clusterChange({
    name: 'send_walk_through',
    description:
      'Send the move-in photos and notes to the tenants to sign. Each gets a link by email, adds what is missing, and signs. The landlord signs last, and then everyone gets a PDF with the photos. Write the notes with note_condition and add the photos with create_upload first.',
    input,
    role: 'manager',
    findCluster: (db, asked) => leaseClusterOf(db, asked.leaseId),
    access: 'approval',
    async change(ctx, asked) {
      const { lease, content, emails: addresses } = await writeWalk(ctx, asked);
      if (photosIn(content).length > MOST_PHOTOS) {
        throw new AppError(
          'invalid_input',
          `Up to ${MOST_PHOTOS} photos fit on one paper. Delete the ones that show the same thing.`,
        );
      }
      const signers = withEmails(signersOf(content), addresses);
      await ctx.drawPaper(content, [], { needsPhotos: true });
      return sendOut(ctx, {
        operation: 'send_walk_through',
        paper: 'walk',
        content,
        signers,
        propertyId: lease.propertyId,
        leaseId: lease.id,
        terms: null,
        expiresAt: expiryFrom(ctx.now, SIGNING_LIFETIME_DAYS),
        booklet: null,
      });
    },
  }),

  clusterRead({
    name: 'read_signing_photo',
    description: 'See a photo on a paper that went out, the way the tenants see it.',
    input: z.strictObject({ signingId: id, photoId: id }),
    role: 'viewer',
    findCluster: (db, asked) => clusterOf(db, 'signings', asked.signingId),
    access: 'person',
    async read(ctx, { signingId, photoId }) {
      const { signing } = await requireSigning(ctx, signingId);
      return readPhotoOn(ctx, signing, photoId);
    },
  }),
];
