import { z } from 'zod';
import type { MemberList, Member as MemberRecord } from '../../shared/records.ts';
import { ROLES, type Role } from '../../shared/roles.ts';
import { type Language, say, t } from '../../shared/translate.ts';
import type { ClusterContext } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import { inLanguage } from '../language.ts';
import { accountChange, type Change, clusterChange, clusterRead } from '../operation.ts';
import { clusterName } from './clusters.ts';
import { id, userId } from './fields.ts';
import { clusterOf } from './sql.ts';

const INVITATIONS_PER_DAY = 20;
const DAY_MS = 24 * 60 * 60 * 1000;

const LEAVES_AN_ADMIN = `(role <> 'admin' OR EXISTS (
  SELECT 1 FROM memberships other
  WHERE other.cluster_id = memberships.cluster_id AND other.role = 'admin' AND other.user_id <> memberships.user_id))`;

const LEAVES_NO_PROPERTIES = `NOT EXISTS (
  SELECT 1 FROM properties p WHERE p.cluster_id = memberships.cluster_id AND p.account_id = memberships.user_id)`;

const role = z
  .enum(ROLES)
  .describe('viewer: sees everything. manager: also adds and edits. admin: also deletes and manages people.');

interface Member {
  name: string;
  role: Role;
  hasProperties: number;
}

async function findMember(ctx: ClusterContext, userId: string): Promise<Member> {
  const member = await ctx.db
    .prepare(
      `SELECT COALESCE(NULLIF(u.name, ''), u.email) AS name, m.role,
              EXISTS (SELECT 1 FROM properties p WHERE p.cluster_id = m.cluster_id AND p.account_id = m.user_id) AS hasProperties
       FROM memberships m JOIN "user" u ON u.id = m.user_id
       WHERE m.cluster_id = ? AND m.user_id = ?`,
    )
    .bind(ctx.clusterId, userId)
    .first<Member>();
  if (!member) throw notFound('member');
  return member;
}

async function removal(ctx: ClusterContext, memberId: string): Promise<Change<unknown>> {
  const member = await findMember(ctx, memberId);
  const refused = member.hasProperties
    ? new AppError(
        'conflict',
        `${member.name} still holds properties in this cluster. Transfer or delete them first.`,
      )
    : new AppError('conflict', 'A cluster needs at least one admin. Make someone else an admin first.');
  return {
    statements: [
      ctx.db
        .prepare(
          `DELETE FROM memberships
           WHERE cluster_id = ? AND user_id = ? AND ${LEAVES_AN_ADMIN} AND ${LEAVES_NO_PROPERTIES}`,
        )
        .bind(ctx.clusterId, memberId),
    ],
    refused,
    summary: `Remove ${member.name} from ${await clusterName(ctx)}`,
    targetId: memberId,
    before: { role: member.role },
    result: { removed: true },
  };
}

/** Invitations waiting for a person. ?1 is their id. */
export const INVITATIONS_FOR_PERSON = `
  SELECT i.id, i.role, c.name AS clusterName, COALESCE(NULLIF(s.name, ''), s.email) AS invitedBy
  FROM invitations i
  JOIN "user" u ON u.email = i.email AND u.emailVerified = 1
  JOIN clusters c ON c.id = i.cluster_id
  LEFT JOIN "user" s ON s.id = i.invited_by
  WHERE u.id = ?1 AND i.status = 'pending' ORDER BY i.created_at`;

/** Theirs when they have an account. Otherwise it's a fair guess that they read what the person inviting them reads. */
async function languageToInvite({ db, actor }: ClusterContext, email: string): Promise<Language> {
  const language = await db
    .prepare(
      `SELECT l.language FROM account_languages l JOIN "user" u ON u.id = l.user_id
       WHERE u.email = ?1 OR u.id = ?2 ORDER BY u.email = ?1 DESC LIMIT 1`,
    )
    .bind(email, actor.userId)
    .first<Language>('language');
  return language ?? 'en';
}

export const memberOperations = [
  clusterRead({
    name: 'list_members',
    description: 'List who can see a cluster and their roles, and who has an invitation waiting.',
    input: z.strictObject({ clusterId: id }),
    role: 'viewer',
    findCluster: async (_db, input) => input.clusterId,
    async read(ctx): Promise<MemberList> {
      const members = await ctx.db
        .prepare(
          `SELECT u.id AS userId, u.name, u.email, m.role, m.created_at AS joinedAt
           FROM memberships m JOIN "user" u ON u.id = m.user_id
           WHERE m.cluster_id = ? ORDER BY m.created_at, m.rowid`,
        )
        .bind(ctx.clusterId)
        .all<MemberRecord>();
      const invitations = await ctx.db
        .prepare(
          `SELECT id, email, role, created_at AS createdAt FROM invitations
           WHERE cluster_id = ? AND status = 'pending' ORDER BY created_at`,
        )
        .bind(ctx.clusterId)
        .all<MemberList['invitations'][number]>();
      return { members: members.results, invitations: invitations.results };
    },
  }),

  clusterChange({
    name: 'invite_member',
    description: 'Invite someone to a cluster by email. They join by signing in with that address.',
    input: z.strictObject({ clusterId: id, email: z.email().max(254).toLowerCase(), role }),
    role: 'admin',
    findCluster: async (_db, input) => input.clusterId,
    access: 'approval',
    async change(ctx, input) {
      const existing = await ctx.db
        .prepare(
          `SELECT EXISTS (SELECT 1 FROM memberships m JOIN "user" u ON u.id = m.user_id
                          WHERE m.cluster_id = ?1 AND u.email = ?2) AS isMember,
                  EXISTS (SELECT 1 FROM invitations
                          WHERE cluster_id = ?1 AND email = ?2 AND status = 'pending') AS isInvited`,
        )
        .bind(ctx.clusterId, input.email)
        .first<{ isMember: number; isInvited: number }>();
      if (existing?.isMember) throw new AppError('conflict', `${input.email} is already in this cluster.`);
      if (existing?.isInvited)
        throw new AppError('conflict', `${input.email} already has an invitation waiting.`);

      const invitationId = crypto.randomUUID();
      const name = await clusterName(ctx);
      const inviter = await findMember(ctx, ctx.actor.userId);
      return {
        statements: [
          ctx.db
            .prepare(
              `INSERT INTO invitations (id, cluster_id, email, role, invited_by, created_at)
               SELECT ?, ?, ?, ?, ?, ?
               WHERE (SELECT count(*) FROM invitations WHERE invited_by = ? AND created_at > ?) < ?`,
            )
            .bind(
              invitationId,
              ctx.clusterId,
              input.email,
              input.role,
              ctx.actor.userId,
              ctx.now.toISOString(),
              ctx.actor.userId,
              new Date(ctx.now.getTime() - DAY_MS).toISOString(),
              INVITATIONS_PER_DAY,
            ),
        ],
        refused: new AppError(
          'limit_reached',
          `You can send ${INVITATIONS_PER_DAY} invitations a day. Try again tomorrow.`,
        ),
        summary: `Invite ${input.email} to ${name} as ${input.role}`,
        targetId: invitationId,
        afterwards: async () => {
          const language = await languageToInvite(ctx, input.email);
          await ctx.sendEmail(
            inLanguage(language, () => ({
              to: input.email,
              subject: t`${inviter.name} invited you to ${name} on ypuf`,
              text: [
                t`${inviter.name} invited you to help with "${name}" on ypuf, as ${say(input.role)}.`,
                t`Sign in with this email address to accept: ${ctx.settings.appUrl}`,
                t`If you don’t know them, ignore this email and nothing will happen.`,
              ].join('\n\n'),
            })),
          );
        },
        result: { id: invitationId, email: input.email, role: input.role },
      };
    },
  }),

  clusterChange({
    name: 'revoke_invitation',
    description: 'Cancel an invitation that has not been accepted.',
    input: z.strictObject({ invitationId: id }),
    role: 'admin',
    findCluster: (db, input) => clusterOf(db, 'invitations', input.invitationId),
    access: 'approval',
    async change(ctx, { invitationId }) {
      const invitation = await ctx.db
        .prepare('SELECT email FROM invitations WHERE id = ?')
        .bind(invitationId)
        .first<{ email: string }>();
      return {
        statements: [
          ctx.db
            .prepare("UPDATE invitations SET status = 'revoked' WHERE id = ? AND status = 'pending'")
            .bind(invitationId),
        ],
        refused: notFound('invitation'),
        summary: `Cancel the invitation for ${invitation?.email}`,
        targetId: invitationId,
        result: { revoked: true },
      };
    },
  }),

  accountChange({
    name: 'accept_invitation',
    description: 'Join a cluster you were invited to.',
    input: z.strictObject({ invitationId: id }),
    access: 'person',
    async change(ctx, { invitationId }) {
      const accountId = ctx.actor.userId;
      const invitation = await ctx.db
        .prepare(
          `SELECT i.cluster_id AS clusterId, i.role, c.name FROM invitations i
           JOIN clusters c ON c.id = i.cluster_id
           JOIN "user" u ON u.email = i.email AND u.emailVerified = 1
           WHERE i.id = ? AND u.id = ? AND i.status = 'pending'`,
        )
        .bind(invitationId, accountId)
        .first<{ clusterId: string; role: Role; name: string }>();
      if (!invitation) throw notFound('invitation');
      return {
        statements: [
          ctx.db
            .prepare(
              `INSERT INTO memberships (cluster_id, user_id, role, created_at)
               SELECT cluster_id, ?, role, ? FROM invitations WHERE id = ? AND status = 'pending'
               ON CONFLICT DO NOTHING`,
            )
            .bind(accountId, ctx.now.toISOString(), invitationId),
          ctx.db
            .prepare("UPDATE invitations SET status = 'accepted' WHERE id = ? AND status = 'pending'")
            .bind(invitationId),
        ],
        refused: notFound('invitation'),
        summary: `Join ${invitation.name} as ${invitation.role}`,
        targetId: accountId,
        logClusterId: invitation.clusterId,
        result: { clusterId: invitation.clusterId, name: invitation.name, role: invitation.role },
      };
    },
  }),

  clusterChange({
    name: 'change_member_role',
    description: "Change someone's role in a cluster.",
    input: z.strictObject({ clusterId: id, userId, role }),
    role: 'admin',
    findCluster: async (_db, input) => input.clusterId,
    access: 'approval',
    async change(ctx, input) {
      const member = await findMember(ctx, input.userId);
      return {
        statements: [
          ctx.db
            .prepare(
              `UPDATE memberships SET role = ?1
               WHERE cluster_id = ?2 AND user_id = ?3 AND (?1 = 'admin' OR ${LEAVES_AN_ADMIN})`,
            )
            .bind(input.role, ctx.clusterId, input.userId),
        ],
        refused: new AppError(
          'conflict',
          'A cluster needs at least one admin. Make someone else an admin first.',
        ),
        summary: `Change ${member.name} from ${member.role} to ${input.role} in ${await clusterName(ctx)}`,
        targetId: input.userId,
        before: { role: member.role },
        result: { userId: input.userId, role: input.role },
      };
    },
  }),

  clusterChange({
    name: 'remove_member',
    description: 'Remove someone from a cluster. Properties they hold there must be transferred first.',
    input: z.strictObject({ clusterId: id, userId }),
    role: 'admin',
    findCluster: async (_db, input) => input.clusterId,
    access: 'approval',
    change: (ctx, input) => removal(ctx, input.userId),
  }),

  clusterChange({
    name: 'leave_cluster',
    description: 'Leave a cluster someone shared with you.',
    input: z.strictObject({ clusterId: id }),
    role: 'viewer',
    findCluster: async (_db, input) => input.clusterId,
    access: 'approval',
    change: (ctx) => removal(ctx, ctx.actor.userId),
  }),
];
