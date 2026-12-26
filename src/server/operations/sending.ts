import { MS_PER_DAY } from '../../shared/dates.ts';
import { listOf } from '../../shared/format.ts';
import type { Mark } from '../../shared/own-papers.ts';
import type { Paper } from '../../shared/papers/paper.ts';
import type { Signatory, SignedPaper } from '../../shared/signing.ts';
import type { ClusterContext } from '../context.ts';
import { AppError } from '../errors.ts';
import { noRoomLeft, storageUsed } from '../files.ts';
import type { Change } from '../operation.ts';
import { loadSigning, nameFor, type RenewalTerms, sendLink } from '../signing.ts';

/** Enough for twenty rentals. Together they keep ypuf from being useful for spam. */
export const SENDS_A_DAY = 20;
const MOST_SIGNERS = 10;

/** Papers that somebody sent since ?2, also again. ?1 is who. */
export const SENT_LATELY = `
  (SELECT count(*) FROM activity_log
   WHERE user_id = ?1 AND created_at > ?2
     AND operation IN ('send_for_signing', 'send_own_paper', 'send_walk_through', 'send_signing_again'))`;

export const tooMany = () =>
  new AppError('limit_reached', `ypuf sends up to ${SENDS_A_DAY} papers a day to be signed. Try tomorrow.`);

export const aDayBefore = (now: Date): string => new Date(now.getTime() - MS_PER_DAY).toISOString();

/** When no email went out, it isn't in the log and doesn't count toward the limit. */
export async function forgetSending(
  ctx: ClusterContext,
  operation: string,
  signingId: string,
): Promise<void> {
  await ctx.db
    .prepare('DELETE FROM activity_log WHERE operation = ? AND target_id = ? AND created_at = ?')
    .bind(operation, signingId, ctx.now.toISOString())
    .run();
}

export const sameName = () =>
  new AppError(
    'invalid_input',
    'Two people on the paper have the same name. Tell them apart, such as with “Jr.” or a middle name.',
  );

/** Gives each of them an address, or says what is missing. */
export function withEmails(people: Signatory[], addresses: Record<string, string>) {
  const names = new Set(people.map(({ name }) => name.trim().toLowerCase()));
  if (names.size < people.length) throw sameName();
  if (people.length > MOST_SIGNERS) {
    throw new AppError('invalid_input', `Up to ${MOST_SIGNERS} people can sign a paper on a screen.`);
  }
  const signers = people.map((person) => ({ ...person, email: addresses[person.name] || null }));
  if (signers.some(({ role, email }) => role === 'Tenant' && email === null)) {
    throw new AppError('invalid_input', 'Every tenant needs an email address, because the link goes there.');
  }
  return signers;
}

interface Outgoing {
  operation: 'send_for_signing' | 'send_own_paper' | 'send_walk_through';
  paper: SignedPaper;
  /** What everyone reads. For a PDF of the owner's own, only the page at the end. */
  content: Paper;
  signers: ReturnType<typeof withEmails>;
  propertyId: string;
  leaseId: string | null;
  terms: RenewalTerms | null;
  expiresAt: string;
  /** The edition of EPA's booklet about lead that goes along. */
  booklet: string | null;
  /** The owner's own PDF, filled in, and what each of them puts where. */
  own?: { bytes: Uint8Array; marks: Mark[] };
}

interface Sent {
  id: string;
  /** Only in a demo, which sends no email, so that whoever looks around can open a tenant's link. */
  links?: { name: string; link: string }[];
}

export async function sendOut(ctx: ClusterContext, outgoing: Outgoing): Promise<Change<Sent>> {
  const { operation, paper, content, signers, propertyId, leaseId, terms, expiresAt, booklet, own } =
    outgoing;
  const { db, actor, clusterId, settings } = ctx;
  const signingId = crypto.randomUUID();
  const fileId = own ? crypto.randomUUID() : null;
  const now = ctx.now.toISOString();
  const called = nameFor({ paper, title: content.title });
  const tenants = signers.filter(({ role }) => role === 'Tenant');
  const links: { name: string; link: string }[] = [];
  if (own && (await storageUsed(db, actor.userId)) + own.bytes.length > settings.storageLimitBytes) {
    throw noRoomLeft();
  }
  const file = own
    ? [
        db
          .prepare(
            `INSERT INTO files (id, cluster_id, account_id, property_id, lease_id, kind, name, content_type,
                                size_bytes, created_at)
             SELECT ?1, cluster_id, ?2, property_id, lease_id, 'document', ?3, 'application/pdf', ?4, ?5
             FROM signings WHERE id = ?6`,
          )
          .bind(fileId, actor.userId, `${content.title}.pdf`, own.bytes.length, now, signingId),
        db
          .prepare('UPDATE signings SET sent_file_id = ?1, marks_json = ?2 WHERE id = ?3')
          .bind(fileId, JSON.stringify(own.marks), signingId),
      ]
    : [];
  return {
    statements: [
      db
        .prepare(
          `INSERT INTO signings (id, cluster_id, property_id, lease_id, paper, title, paper_json, terms_json, status,
                                 created_by, created_at, expires_at, booklet)
           SELECT ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 'out', ?1, ?11, ?12, ?13
           WHERE ${SENT_LATELY} < ${SENDS_A_DAY}`,
        )
        .bind(
          actor.userId,
          aDayBefore(ctx.now),
          signingId,
          clusterId,
          propertyId,
          leaseId,
          paper,
          content.title,
          JSON.stringify(content),
          terms && JSON.stringify(terms),
          now,
          expiresAt,
          booklet,
        ),
      ...signers.map(({ role, name, email }, position) =>
        db
          .prepare(
            `INSERT INTO signers (id, signing_id, cluster_id, position, role, name, email)
             SELECT ?1, id, cluster_id, ?2, ?3, ?4, ?5 FROM signings WHERE id = ?6`,
          )
          .bind(crypto.randomUUID(), position, role, name, email, signingId),
      ),
      ...file,
    ],
    refused: tooMany(),
    summary: `Send ${called} to ${listOf(tenants.map(({ name }) => name))} to sign`,
    targetId: signingId,
    ...(own &&
      fileId !== null && {
        async beforehand() {
          await ctx.files.put(fileId, own.bytes, { httpMetadata: { contentType: 'application/pdf' } });
        },
        otherwise: () => ctx.files.delete(fileId),
      }),
    async afterwards() {
      const { signing, signers: added } = await loadSigning(db, signingId);
      try {
        for (const tenant of added.filter(({ role }) => role === 'Tenant')) {
          links.push({ name: tenant.name, link: await sendLink(ctx, signing, tenant) });
        }
      } catch (error) {
        console.error('A link to sign did not go out', error instanceof Error ? error.name : 'unknown');
        await db.batch([
          db.prepare("UPDATE signings SET status = 'taken_back' WHERE id = ?").bind(signingId),
          db.prepare('DELETE FROM files WHERE id = ?').bind(fileId),
        ]);
        if (links.length === 0) await forgetSending(ctx, operation, signingId);
        throw new AppError('unavailable', 'The email didn’t go out, so nobody can sign it. Try again later.');
      }
    },
    result: { id: signingId, ...(settings.isDemo && { links }) },
  };
}
