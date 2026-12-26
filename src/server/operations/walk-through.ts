import { z } from 'zod';
import { mostOnOneDay, moveInPaper, moveOutPaper } from '../../shared/papers/walk.ts';
import { MOMENTS } from '../../shared/records.ts';
import { SIGNING_LIFETIME_DAYS, signersOf } from '../../shared/signing.ts';
import type { ClusterContext } from '../context.ts';
import { AppError } from '../errors.ts';
import { clusterChange, clusterRead } from '../operation.ts';
import { expiryFrom, readPhotoOn } from '../signing.ts';
import { id } from './fields.ts';
import { dayFor, findLease, leaseClusterOf, tenancyOf, tenantsOf } from './leases.ts';
import { factsAbout } from './papers.ts';
import { roomStatements, roomsOf } from './rooms.ts';
import { sendOut, withEmails } from './sending.ts';
import { emails, requireSigning } from './signing.ts';
import { clusterOf } from './sql.ts';

/** From one day. Enough for a big house, and both days together still fit into an email. */
const MOST_PHOTOS = 80;

const input = z.strictObject({
  leaseId: id,
  moment: z
    .enum(MOMENTS)
    .optional()
    .describe(
      'in: the day they moved in, if left out. out: the day they left, next to the day they moved in',
    ),
  emails: emails.optional().describe('Only for addresses that differ from the ones on the lease, by name'),
});

export type WalkThroughInput = z.infer<typeof input>;

const sameName = (one: string, other: string): boolean =>
  one.trim().toLowerCase() === other.trim().toLowerCase();

/** The paper, and where it goes: the addresses on the lease, unless somebody said another one. */
export async function writeWalk(
  ctx: ClusterContext,
  { leaseId, moment = 'in', emails: typed = {} }: WalkThroughInput,
) {
  const lease = await findLease(ctx, leaseId);
  const tenants = tenantsOf(lease);
  const stranger = Object.keys(typed).find((name) => !tenants.some((tenant) => sameName(tenant.name, name)));
  if (stranger !== undefined) {
    throw new AppError(
      'invalid_input',
      `“${stranger}” isn’t on this lease. Use the full name from the lease.`,
    );
  }
  if (moment === 'out' && lease.movedOutOn === null) {
    throw new AppError('conflict', 'Record the move-out first.');
  }
  if (moment === 'out' && (lease.movedOutOn ?? '') > dayFor(ctx, undefined)) {
    throw new AppError('conflict', 'They haven’t left yet. Send it on the day they do, or later.');
  }
  // What the rooms looked like on the first day can be on the lease that this one renews.
  const tenancy = await tenancyOf(ctx, leaseId);
  const leaseIds = JSON.stringify(tenancy.map((one) => one.id));
  const [notes, photos, added] = await ctx.db.batch([
    ...roomStatements(ctx.db, leaseIds),
    // Also when somebody else never signed it or said no, because this tenant said so on the first day.
    ctx.db
      .prepare(
        `SELECT DISTINCT signer.name, signer.note FROM signers signer JOIN signings s ON s.id = signer.signing_id
         WHERE s.lease_id IN (SELECT value FROM json_each(?)) AND s.paper = 'walk' AND s.status <> 'taken_back'
           AND signer.signed_at IS NOT NULL AND signer.note IS NOT NULL
         ORDER BY s.created_at, signer.position`,
      )
      .bind(leaseIds),
  ]);
  const rooms = roomsOf(notes?.results, photos?.results);
  if (!rooms.some((room) => room[moment].note !== null || room[moment].photos.length > 0)) {
    throw new AppError('invalid_input', 'Add a photo or a note of at least one room first.');
  }
  const { landlords, address } = await factsAbout(ctx, null, { leaseId }, dayFor(ctx, undefined));
  const walk = {
    address,
    tenants: tenants.map(({ name }) => name),
    landlord: landlords[0] ?? '',
    startsOn: tenancy[0]?.startsOn ?? lease.startsOn,
    rooms,
  };
  const { movedOutOn } = lease;
  const content =
    moment === 'out' && movedOutOn !== null
      ? moveOutPaper({
          ...walk,
          movedOutOn,
          added: (added?.results ?? []) as unknown as { name: string; note: string }[],
        })
      : moveInPaper(walk);
  const addresses = Object.fromEntries(
    tenants.map(({ name, email }) => {
      const other = Object.entries(typed).find(([typedName]) => sameName(typedName, name))?.[1];
      return [name, other || (email ?? '')];
    }),
  );
  return { lease, moment, content, emails: addresses };
}

export const walkThroughOperations = [
  clusterChange({
    name: 'send_walk_through',
    description:
      'Send the photos and notes of the rooms to the tenants to sign. Each gets a link by email, adds what is missing, and signs. The landlord signs last, and then everyone gets a PDF with the photos. Write the notes with note_condition and add the photos with create_upload first. For the day they left, note that with end_lease first. That paper says nothing about who pays, and asks for their new address when nobody knows it.',
    input,
    role: 'manager',
    findCluster: (db, asked) => leaseClusterOf(db, asked.leaseId),
    access: 'approval',
    async change(ctx, asked) {
      const { lease, moment, content, emails: addresses } = await writeWalk(ctx, asked);
      if (mostOnOneDay(content) > MOST_PHOTOS) {
        throw new AppError(
          'invalid_input',
          `Up to ${MOST_PHOTOS} photos from one day fit on one paper. Delete the ones that show the same thing.`,
        );
      }
      const signers = withEmails(signersOf(content), addresses);
      await ctx.drawPaper(content, [], { needsPhotos: true });
      return sendOut(ctx, {
        operation: 'send_walk_through',
        paper: moment === 'out' ? 'walk_out' : 'walk',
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
