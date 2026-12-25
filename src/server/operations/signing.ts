import { z } from 'zod';
import { MS_PER_DAY } from '../../shared/dates.ts';
import { listOf } from '../../shared/format.ts';
import type { PageNeed } from '../../shared/home.ts';
import { AMOUNT_PATTERN, fromCents, toCents } from '../../shared/money.ts';
import { answersFor, writePaper } from '../../shared/papers/index.ts';
import type { Answers } from '../../shared/papers/paper.ts';
import {
  hasNamesakes,
  openPlaces,
  SIGNABLE,
  SIGNING_LIFETIME_DAYS,
  type SignablePaper,
  type Signing,
  type SigningDetail,
  signersOf,
} from '../../shared/signing.ts';
import type { ClusterContext } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import { clusterChange, clusterRead } from '../operation.ts';
import {
  endOfDay,
  expiryFrom,
  loadSigning,
  moveOn,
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
import { clusterOf } from './sql.ts';

/** Enough for a whole building that renews at once. It keeps ypuf from being useful for spam. */
/** Enough for twenty rentals. Together they keep ypuf from being useful for spam. */
const SENDS_A_DAY = 20;
const MOST_SIGNERS = 10;

/** Papers that somebody sent since ?2, also again. ?1 is who. */
const SENT_LATELY = `
  (SELECT count(*) FROM activity_log
   WHERE user_id = ?1 AND created_at > ?2 AND operation IN ('send_for_signing', 'send_signing_again'))`;

const tooMany = () =>
  new AppError('limit_reached', `ypuf sends up to ${SENDS_A_DAY} papers a day to be signed. Try tomorrow.`);

/** When no email went out, it isn't in the log and doesn't count toward the limit. */
async function forgetSending(ctx: ClusterContext, operation: string, signingId: string): Promise<void> {
  await ctx.db
    .prepare('DELETE FROM activity_log WHERE operation = ? AND target_id = ? AND created_at = ?')
    .bind(operation, signingId, ctx.now.toISOString())
    .run();
}

const aDayBefore = (now: Date): string => new Date(now.getTime() - MS_PER_DAY).toISOString();

const emails = z
  .record(z.string().max(200), z.union([z.email().max(200), z.literal('')]))
  .describe('The email address for each name on a line to sign. A landlord without one signs in ypuf.');

const termsOf = (paper: SignablePaper, typed: Answers): RenewalTerms | null => {
  const { startsOn = '', endsOn = '', term, rent = '' } = typed;
  if (paper !== 'renewal') return null;
  return { startsOn, endsOn: term === 'monthly' ? null : endsOn, rent: fromCents(toCents(rent)) };
};

const isRent = (typed: Answers): boolean =>
  AMOUNT_PATTERN.test(typed.rent ?? '') && toCents(typed.rent ?? '0') > 0;

async function requireSigning(ctx: ClusterContext, signingId: string) {
  const loaded = await loadSigning(ctx.db, signingId);
  if (loaded.signing.clusterId !== ctx.clusterId) throw notFound('paper');
  return loaded;
}

const lower = (title: string): string => title.charAt(0).toLowerCase() + title.slice(1);

interface NeedRow {
  id: string;
  propertyId: string;
  title: string;
  status: Signing['status'];
  since: string;
  declinedBy: string | null;
  isExpired: number;
}

/** A paper that waits for the landlord, one that somebody said no to, and one that ran out. */
export const signingNeeds: NeedSource = {
  statement: (ctx) =>
    ctx.db
      .prepare(
        `SELECT s.id, s.property_id AS propertyId, s.title, s.status, s.expires_at <= ?2 AS isExpired,
                COALESCE((SELECT max(signed_at) FROM signers WHERE signing_id = s.id), s.created_at) AS since,
                (SELECT name FROM signers WHERE signing_id = s.id AND declined_at IS NOT NULL) AS declinedBy
         FROM signings s
         WHERE s.cluster_id IN (${MINE})
           AND (s.status = 'declined' OR (s.status = 'out' AND (
             (s.expires_at <= ?2 AND EXISTS (SELECT 1 FROM signers WHERE signing_id = s.id AND signed_at IS NULL)) OR (
             EXISTS (SELECT 1 FROM signers WHERE signing_id = s.id AND role = 'Landlord' AND email IS NULL
                       AND signed_at IS NULL)
             AND NOT EXISTS (SELECT 1 FROM signers WHERE signing_id = s.id AND role = 'Tenant'
                               AND signed_at IS NULL)))))`,
      )
      .bind(ctx.actor.userId, ctx.now.toISOString()),
  read: (rows) =>
    (rows as NeedRow[]).map(({ id: signingId, propertyId, title, status, since, declinedBy, isExpired }) => {
      const what =
        status === 'declined'
          ? `${declinedBy ?? 'Somebody'} said no to the ${lower(title)}`
          : isExpired
            ? `Not everyone signed the ${lower(title)} in time`
            : `Your turn to sign the ${lower(title)}`;
      return {
        kind: 'signing',
        id: signingId,
        recordId: signingId,
        propertyId,
        title: what,
        amount: null,
        due: null,
        since,
      } satisfies PageNeed & { propertyId: string };
    }),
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
      'Send a paper out to be signed on a screen. It can be a renewal, a pet agreement, or a lease. Each tenant gets a link by email, and the landlord signs last. Once everyone has, each gets the PDF, and a renewal goes into the records by itself. Fill it in with write_paper first, and send the same answers here. Nothing may be left empty.',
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
      if (hasNamesakes(content)) {
        throw new AppError(
          'invalid_input',
          'Two people on the paper have the same name. Tell them apart, such as with “Jr.” or a middle name.',
        );
      }
      const people = signersOf(content).map((person) => ({
        ...person,
        id: crypto.randomUUID(),
        email: addresses[person.name] || null,
      }));
      if (people.length > MOST_SIGNERS) {
        throw new AppError('invalid_input', `Up to ${MOST_SIGNERS} people can sign a paper on a screen.`);
      }
      if (people.some(({ role, email }) => role === 'Tenant' && email === null)) {
        throw new AppError(
          'invalid_input',
          'Every tenant needs an email address, because the link goes there.',
        );
      }
      const signingId = crypto.randomUUID();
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
      const tenants = people.filter(({ role }) => role === 'Tenant');
      const links: { name: string; link: string }[] = [];
      return {
        statements: [
          ctx.db
            .prepare(
              `INSERT INTO signings (id, cluster_id, property_id, lease_id, paper, title, paper_json, terms_json, status,
                                     created_by, created_at, expires_at)
               SELECT ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 'out', ?1, ?11, ?12
               WHERE ${SENT_LATELY} < ${SENDS_A_DAY}`,
            )
            .bind(
              ctx.actor.userId,
              aDayBefore(ctx.now),
              signingId,
              ctx.clusterId,
              place,
              leaseId ?? null,
              paper,
              content.title,
              JSON.stringify(content),
              terms && JSON.stringify(terms),
              now,
              expiresAt,
            ),
          ...people.map((person, position) =>
            ctx.db
              .prepare(
                `INSERT INTO signers (id, signing_id, cluster_id, position, role, name, email)
                 SELECT ?1, id, cluster_id, ?2, ?3, ?4, ?5 FROM signings WHERE id = ?6`,
              )
              .bind(person.id, position, person.role, person.name, person.email, signingId),
          ),
        ],
        refused: tooMany(),
        summary: `Send the ${lower(content.title)} to ${listOf(tenants.map(({ name }) => name))} to sign`,
        targetId: signingId,
        async afterwards() {
          const { signing, signers } = await loadSigning(ctx.db, signingId);
          try {
            for (const tenant of signers.filter(({ role }) => role === 'Tenant')) {
              links.push({ name: tenant.name, link: await sendLink(ctx, signing, tenant) });
            }
          } catch (error) {
            console.error('A link to sign did not go out', error instanceof Error ? error.name : 'unknown');
            await ctx.db
              .prepare("UPDATE signings SET status = 'taken_back' WHERE id = ?")
              .bind(signingId)
              .run();
            if (links.length === 0) await forgetSending(ctx, 'send_for_signing', signingId);
            throw new AppError(
              'unavailable',
              'The email didn’t go out, so nobody can sign it. Try again later.',
            );
          }
        },
        // A demo sends no email, so whoever looks around can open a tenant's link from the page.
        result: { id: signingId, ...(ctx.settings.isDemo && { links }) },
      };
    },
  }),

  clusterRead({
    name: 'list_signings',
    description:
      'List papers that went out to be signed. Newest first, with who has signed, who hasn’t, and who said no.',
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
        const { content: _, ...rest } = presentSigning({ signing, signers });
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
        summary: `Sign the ${lower(signing.title)} as ${me.name}`,
        targetId: signingId,
        afterwards: () => moveOn(ctx, signingId),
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
        summary: `Send the ${lower(signing.title)} to ${signer.name} again, at ${to}`,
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
              `UPDATE signings SET status = 'taken_back' WHERE id = ?1 AND cluster_id = ?2 AND (status = 'declined' OR (
                 status = 'out' AND EXISTS (SELECT 1 FROM signers WHERE signing_id = ?1 AND signed_at IS NULL)))`,
            )
            .bind(signingId, ctx.clusterId),
        ],
        refused: new AppError('conflict', 'Everyone has signed this already.'),
        summary: `Take back the ${lower(signing.title)}`,
        targetId: signingId,
        result: { id: signingId },
      };
    },
  }),
];
