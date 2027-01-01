import { z } from 'zod';
import { listOf } from '../../shared/format.ts';
import type { PageNeed } from '../../shared/home.ts';
import { bookletFor } from '../../shared/lead.ts';
import { AMOUNT_PATTERN, fromCents, toCents } from '../../shared/money.ts';
import { answersFor, writePaper } from '../../shared/papers/index.ts';
import type { Answers } from '../../shared/papers/paper.ts';
import {
  CALL_AFTER_DAYS,
  hasNamesakes,
  openPlaces,
  SIGNABLE,
  SIGNING_LIFETIME_DAYS,
  type SignablePaper,
  type SignedPaper,
  type Signing,
  type SigningDetail,
  signersOf,
} from '../../shared/signing.ts';
import { type ClusterContext, isAgent } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import { clusterChange, clusterRead } from '../operation.ts';
import {
  endOfDay,
  expiryFrom,
  loadSigning,
  moveOn,
  nameFor,
  presentSigning,
  type RenewalTerms,
  requireDrawable,
  requireRenewable,
  SELECT_SIGNER,
  SELECT_SIGNING,
  type SigningRow,
  sendLink,
  signatureFields,
  signStatement,
} from '../signing.ts';
import { id } from './fields.ts';
import { dayFor, findLease } from './leases.ts';
import { MINE, type NeedSource } from './needs.ts';
import { answers, factsAbout, requireAgreement } from './papers.ts';
import {
  aDayBefore,
  forgetSending,
  SENDS_A_DAY,
  SENT_LATELY,
  sameName,
  sendOut,
  tooMany,
  withEmails,
} from './sending.ts';
import { clusterOf } from './sql.ts';

/** Enough for a whole building that renews at once. It keeps ypuf from being useful for spam. */
export const emails = z
  .record(z.string().max(200), z.union([z.email().max(200), z.literal('')]))
  .describe('The email address for each name on a line to sign. A landlord without one signs in ypuf.');

const termsOf = (paper: SignablePaper, typed: Answers): RenewalTerms | null => {
  const { startsOn = '', endsOn = '', term, rent = '' } = typed;
  if (paper !== 'renewal') return null;
  return { startsOn, endsOn: term === 'monthly' ? null : endsOn, rent: fromCents(toCents(rent)) };
};

const isRent = (typed: Answers): boolean =>
  AMOUNT_PATTERN.test(typed.rent ?? '') && toCents(typed.rent ?? '0') > 0;

export async function requireSigning(ctx: ClusterContext, signingId: string) {
  const loaded = await loadSigning(ctx.db, signingId);
  if (loaded.signing.clusterId !== ctx.clusterId) throw notFound('paper');
  return loaded;
}

interface NeedRow {
  id: string;
  propertyId: string;
  paper: SignedPaper;
  title: string;
  status: Signing['status'];
  since: string;
  declinedBy: string | null;
  isExpired: number;
  /** The names of tenants who have had their link for days, as JSON. */
  slowJson: string;
}

const SLOW_TENANT = `signing_id = s.id AND role = 'Tenant' AND signed_at IS NULL AND asked_at <= ?3`;

function whatItNeeds({ paper, title, status, declinedBy, isExpired, slowJson }: NeedRow): string {
  const called = nameFor({ paper, title });
  if (status === 'declined') return `${declinedBy ?? 'Somebody'} said no to ${called}`;
  if (isExpired) return `Not everyone signed ${called} in time`;
  const slow = JSON.parse(slowJson) as string[];
  if (slow.length === 0) return `Your turn to sign ${called}`;
  return `${listOf(slow)} ${slow.length === 1 ? 'hasn’t' : 'haven’t'} signed ${called} yet`;
}

/** A paper that waits for the landlord, or for a tenant who takes long, one that somebody said no to, and one that ran out. */
export const signingNeeds: NeedSource = {
  statement: (ctx) =>
    ctx.db
      .prepare(
        `SELECT s.id, s.property_id AS propertyId, s.paper, s.title, s.status, s.expires_at <= ?2 AS isExpired,
                COALESCE((SELECT max(signed_at) FROM signers WHERE signing_id = s.id), s.created_at) AS since,
                (SELECT name FROM signers WHERE signing_id = s.id AND declined_at IS NOT NULL) AS declinedBy,
                (SELECT json_group_array(name) FROM (
                   SELECT name FROM signers WHERE ${SLOW_TENANT} ORDER BY position)) AS slowJson
         FROM signings s
         WHERE s.cluster_id IN (${MINE})
           AND (s.status = 'declined' OR (s.status = 'out' AND (
             (s.expires_at <= ?2 AND EXISTS (SELECT 1 FROM signers WHERE signing_id = s.id AND signed_at IS NULL)) OR (
             EXISTS (SELECT 1 FROM signers WHERE signing_id = s.id AND role = 'Landlord' AND email IS NULL
                       AND signed_at IS NULL)
             AND NOT EXISTS (SELECT 1 FROM signers WHERE signing_id = s.id AND role = 'Tenant'
                               AND signed_at IS NULL))
             OR EXISTS (SELECT 1 FROM signers WHERE ${SLOW_TENANT}))))`,
      )
      .bind(ctx.actor.userId, ctx.now.toISOString(), expiryFrom(ctx.now, -CALL_AFTER_DAYS)),
  read: (rows) =>
    (rows as NeedRow[]).map(
      (row) =>
        ({
          kind: 'signing',
          id: row.id,
          recordId: row.id,
          propertyId: row.propertyId,
          title: whatItNeeds(row),
          amount: null,
          due: null,
          since: row.since,
        }) satisfies PageNeed & { propertyId: string },
    ),
};

const signingInput = z.strictObject({
  clusterId: id,
  paper: z.enum(SIGNABLE),
  leaseId: id.optional().describe('Always for a renewal'),
  propertyId: id.optional(),
  unitId: id.optional(),
  answers: answers.optional(),
  emails,
});

export type SigningInput = z.infer<typeof signingInput>;

export const signingOperations = [
  clusterChange({
    name: 'send_for_signing',
    description:
      'Send a paper out to be signed on a screen. It can be a renewal, a pet agreement, or a lease. Each tenant gets a link by email, and the landlord signs last. Once everyone has, each gets the PDF, and a renewal goes into the records by itself. ypuf adds EPA’s booklet about lead when the home may be from before 1978, and reminds whoever hasn’t signed after 3 days, once. Fill it in with write_paper first, and send the same answers here. Nothing may be left empty.',
    input: signingInput,
    role: 'manager',
    findCluster: async (_, input) => input.clusterId,
    access: 'approval',
    async change(ctx, { paper, answers: typed = {}, emails: addresses, leaseId, propertyId, unitId }) {
      await requireAgreement(ctx);
      const lease = leaseId === undefined ? null : await findLease(ctx, leaseId);
      if (paper === 'renewal' && lease === null) {
        throw new AppError('invalid_input', 'A renewal needs the lease that it renews.');
      }
      if (paper === 'renewal' && (lease?.renewedById || lease?.movedOutOn)) {
        throw new AppError('conflict', 'This lease was already renewed, or the tenant moved out.');
      }
      const about = { leaseId, propertyId, unitId };
      const facts = await factsAbout(ctx, paper, about, dayFor(ctx, undefined));
      const place = lease?.propertyId ?? propertyId;
      if (place === undefined) throw new AppError('invalid_input', 'Pick the rental that it’s for first.');
      const all = answersFor(paper, facts, typed);
      const content = writePaper(paper, facts, typed);
      const open = openPlaces(content);
      if (open > 0) {
        throw new AppError(
          'invalid_input',
          'Something in the paper is still empty. Nobody can write on a screen, so fill in everything first.',
        );
      }
      if (paper !== 'pets' && !isRent(all)) {
        throw new AppError('invalid_input', 'The rent has to be more than zero.');
      }
      if (hasNamesakes(content)) throw sameName();
      const signers = withEmails(signersOf(content), addresses);
      const now = ctx.now.toISOString();
      const lasts = expiryFrom(ctx.now, SIGNING_LIFETIME_DAYS);
      const expiresAt = all.signBy && endOfDay(all.signBy) < lasts ? endOfDay(all.signBy) : lasts;
      if (expiresAt <= now) {
        throw new AppError('invalid_input', 'The day to sign by is over already. Pick a later one.');
      }
      await ctx.drawPaper(
        { ...content, blocks: [...content.blocks, { kind: 'text', text: facts.address }] },
        [],
      );
      if (paper === 'lease' && all.term !== 'monthly' && (all.endsOn ?? '') < (all.startsOn ?? '')) {
        throw new AppError('invalid_input', 'The lease ends before it starts.');
      }
      const terms = termsOf(paper, all);
      if (terms !== null && leaseId !== undefined) await requireRenewable(ctx, leaseId, terms);
      return sendOut(ctx, {
        operation: 'send_for_signing',
        paper,
        content,
        signers,
        propertyId: place,
        leaseId: leaseId ?? null,
        terms,
        expiresAt,
        booklet: bookletFor({ paper, title: content.title }, facts),
      });
    },
  }),

  clusterRead({
    name: 'list_signings',
    description:
      'List papers that went out to be signed. Newest first, with who has signed, who hasn’t, whom ypuf reminded, and who said no.',
    input: z.strictObject({ clusterId: id, leaseId: id.optional() }),
    role: 'viewer',
    findCluster: async (_, input) => input.clusterId,
    async read(ctx, { leaseId }): Promise<Signing[]> {
      const { results: found } = await ctx.db
        .prepare(
          `${SELECT_SIGNING} WHERE s.cluster_id = ?1 AND (?2 IS NULL OR s.lease_id = ?2)
           ORDER BY s.created_at DESC LIMIT 200`,
        )
        .bind(ctx.clusterId, leaseId ?? null)
        .all<SigningRow>();
      const { results: people } = await ctx.db
        .prepare(`${SELECT_SIGNER} WHERE cluster_id = ? ORDER BY signing_id, position`)
        .bind(ctx.clusterId)
        .all<Parameters<typeof presentSigning>[0]['signers'][number]>();
      return found.map((signing) => {
        const signers = people.filter(({ signingId }) => signingId === signing.id);
        const { content: _, own: __, ...rest } = presentSigning({ signing, signers });
        return rest;
      });
    },
  }),

  clusterRead({
    name: 'get_signing',
    description: 'Read one paper that went out to be signed.',
    input: z.strictObject({ signingId: id }),
    role: 'viewer',
    findCluster: (db, input) => clusterOf(db, 'signings', input.signingId),
    async read(ctx, { signingId }): Promise<SigningDetail> {
      return presentSigning(await requireSigning(ctx, signingId));
    },
  }),

  clusterChange({
    name: 'sign_paper',
    description: 'Sign a paper as its landlord, after the tenants did.',
    input: z.strictObject({ signingId: id, signerId: id, ...signatureFields }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'signings', input.signingId),
    access: 'person',
    async change(ctx, { signingId, signerId, ...signature }) {
      const { signing, signers } = await requireSigning(ctx, signingId);
      const me = signers.find((signer) => signer.id === signerId);
      if (me?.role !== 'Landlord' || me.email !== null) throw notFound('line to sign');
      await requireDrawable(ctx, signature.name);
      const account = await ctx.db
        .prepare('SELECT email FROM "user" WHERE id = ?')
        .bind(ctx.actor.userId)
        .first<string>('email');
      const origin = { ip: null, browser: `Signed in to ypuf as ${account ?? 'an account that is gone'}` };
      return {
        statements: [signStatement(ctx, signerId, signature, origin)],
        refused: new AppError(
          'conflict',
          'This can’t be signed right now. Reload the page to see where it stands.',
        ),
        summary: `Sign ${nameFor(signing)} as ${me.name}`,
        targetId: signingId,
        afterwards: () => moveOn(ctx, signingId, ctx.actor.userId),
        result: { id: signingId },
      };
    },
  }),

  clusterChange({
    name: 'send_signing_again',
    description:
      'Email a new link to someone who hasn’t signed yet. It goes to the same address or another one, and the old link stops working.',
    input: z.strictObject({ signingId: id, signerId: id, email: z.email().max(200).optional() }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'signings', input.signingId),
    access: 'approval',
    async change(ctx, { signingId, signerId, email }) {
      const { signing, signers } = await requireSigning(ctx, signingId);
      const signer = signers.find((one) => one.id === signerId);
      const to = email ?? signer?.email ?? null;
      if (!signer || to === null) throw notFound('line to sign');
      const links: { name: string; link: string }[] = [];
      const lately = await ctx.db
        .prepare(`SELECT ${SENT_LATELY} AS count`)
        .bind(ctx.actor.userId, aDayBefore(ctx.now))
        .first<number>('count');
      return {
        statements: [
          ctx.db
            .prepare(
              `UPDATE signers SET email = email WHERE id = ?3 AND signed_at IS NULL AND email IS NOT NULL
                 AND ${SENT_LATELY} < ${SENDS_A_DAY}
                 AND EXISTS (SELECT 1 FROM signings WHERE id = signing_id AND status = 'out' AND expires_at > ?4)
                 AND (role = 'Tenant' OR NOT EXISTS (
                   SELECT 1 FROM signers other
                   WHERE other.signing_id = signers.signing_id AND other.role = 'Tenant' AND other.signed_at IS NULL))`,
            )
            .bind(ctx.actor.userId, aDayBefore(ctx.now), signerId, ctx.now.toISOString()),
        ],
        refused:
          (lately ?? 0) < SENDS_A_DAY
            ? new AppError('conflict', 'They signed already, or it isn’t their turn.')
            : tooMany(),
        summary: `Send ${nameFor(signing)} to ${signer.name} again, at ${to}`,
        targetId: signingId,
        async afterwards() {
          try {
            links.push({ name: signer.name, link: await sendLink(ctx, signing, signer, to) });
          } catch (error) {
            await forgetSending(ctx, 'send_signing_again', signingId);
            if (error instanceof AppError) throw error;
            console.error('A link to sign did not go out', error instanceof Error ? error.name : 'unknown');
            throw new AppError(
              'unavailable',
              'The email didn’t go out. A link they already have still works.',
            );
          }
        },
        result: { id: signingId, ...(ctx.settings.isDemo && { links }) },
      };
    },
  }),

  clusterChange({
    name: 'take_back_signing',
    description:
      'Stop a paper that is out to be signed. Also puts away one that somebody said no to. The links stop working. What everyone has signed can’t be taken back.',
    input: z.strictObject({ signingId: id }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'signings', input.signingId),
    access: 'write',
    async change(ctx, { signingId }) {
      const { signing } = await requireSigning(ctx, signingId);
      return {
        statements: [
          ctx.db
            .prepare(
              `UPDATE signings SET status = 'taken_back', expires_at = COALESCE(?3, expires_at)
               WHERE id = ?1 AND cluster_id = ?2 AND (status = 'declined' OR (
                 status = 'out' AND EXISTS (SELECT 1 FROM signers WHERE signing_id = ?1 AND signed_at IS NULL)))`,
            )
            .bind(signingId, ctx.clusterId, isAgent(ctx.actor) ? null : ctx.now.toISOString()),
          // What an AI takes back can be undone, so there the PDF and the photos stay until it's over.
          ...(isAgent(ctx.actor)
            ? []
            : [
                ctx.db
                  .prepare(
                    `DELETE FROM files WHERE id = (
                       SELECT sent_file_id FROM signings WHERE id = ? AND cluster_id = ? AND status = 'taken_back')`,
                  )
                  .bind(signingId, ctx.clusterId),
              ]),
        ],
        refused: new AppError('conflict', 'Everyone has signed this already.'),
        summary: `Take back ${nameFor(signing)}`,
        targetId: signingId,
        result: { id: signingId },
      };
    },
  }),
];
