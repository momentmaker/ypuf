import { z } from 'zod';
import type { Invitation } from '../../shared/home.ts';
import type { Account, Agent, Cluster } from '../../shared/records.ts';
import { LANGUAGE_IDS, LANGUAGES } from '../../shared/translate.ts';
import { propertyUsage } from '../accounts.ts';
import { newAgentLogin } from '../agent-keys.ts';
import { WRITE_SCOPE } from '../auth.ts';
import { AppError, notFound } from '../errors.ts';
import { storageUsed, sweepDeletedFiles } from '../files.ts';
import { accountChange, accountRead } from '../operation.ts';
import { UNLIMITED } from '../settings.ts';
import { line } from './fields.ts';
import { INVITATIONS_FOR_PERSON } from './members.ts';

export const accountOperations = [
  accountRead({
    name: 'get_account',
    description:
      'Start here. Returns the signed-in person, the language they read ypuf in, their clusters (shared groups of properties) with their role in each and who shares it, waiting invitations, and how many properties and how much storage they may use.',
    input: z.strictObject({}),
    async read(ctx): Promise<Account> {
      const { userId } = ctx.actor;
      const [user, clusters, invitations, sharing] = await ctx.db.batch([
        ctx.db
          .prepare(
            `SELECT u.id, u.name, u.email, l.language FROM "user" u
             LEFT JOIN account_languages l ON l.user_id = u.id WHERE u.id = ?`,
          )
          .bind(userId),
        ctx.db
          .prepare(
            `SELECT c.id, c.name, m.role, (
                 SELECT COALESCE(NULLIF(u.name, ''), u.email) FROM memberships o JOIN "user" u ON u.id = o.user_id
                 WHERE o.cluster_id = m.cluster_id AND o.role = 'admin'
                   AND (o.created_at, o.rowid) < (m.created_at, m.rowid)
                 ORDER BY o.created_at, o.rowid LIMIT 1) AS sharedBy
             FROM memberships m JOIN clusters c ON c.id = m.cluster_id
             WHERE m.user_id = ? ORDER BY c.created_at, c.rowid`,
          )
          .bind(userId),
        ctx.db.prepare(INVITATIONS_FOR_PERSON).bind(userId),
        ctx.db.prepare('SELECT 1 FROM price_sharers WHERE user_id = ?').bind(userId),
      ]);
      const { limit, used } = await propertyUsage(ctx);
      const { storageLimitBytes, contactEmail } = ctx.settings;
      const [row] = (user?.results ?? []) as (Account['user'] & Pick<Account, 'language'>)[];
      if (!row) throw notFound('account');
      const { language, ...person } = row;
      return {
        user: person,
        language,
        clusters: (clusters?.results ?? []) as Cluster[],
        invitations: (invitations?.results ?? []) as Invitation[],
        propertyLimit: limit,
        propertiesUsed: used,
        storageLimitBytes: storageLimitBytes === UNLIMITED ? null : storageLimitBytes,
        storageUsedBytes: await storageUsed(ctx.db, userId),
        isSharingPrices: (sharing?.results.length ?? 0) > 0,
        contactEmail,
      };
    },
  }),

  accountRead({
    name: 'export_everything',
    description:
      'Get the link to download everything the person can see. That is spreadsheets, a complete data file, and every receipt, photo, and document. They must open it in a browser where they are signed in.',
    input: z.strictObject({}),
    read: async (ctx) => ({ downloadUrl: new URL('/api/export', ctx.settings.appUrl).toString() }),
  }),

  accountRead({
    name: 'list_agents',
    description: 'List the AI agents this person has connected.',
    input: z.strictObject({}),
    async read(ctx): Promise<Agent[]> {
      const { results } = await ctx.db
        .prepare(
          `SELECT consent.id, c.name, instr(consent.scopes, ?2) > 0 AS canWrite, consent.createdAt AS connectedAt,
                  0 AS isExpected
           FROM oauthConsent consent JOIN oauthClient c ON c.clientId = consent.clientId
           WHERE consent.userId = ?1
           UNION ALL
           SELECT id, name, can_write, created_at, first_used_at IS NULL FROM agent_keys WHERE user_id = ?1
           ORDER BY connectedAt`,
        )
        .bind(ctx.actor.userId, WRITE_SCOPE)
        .all<Omit<Agent, 'canWrite' | 'isExpected'> & { canWrite: number; isExpected: number }>();
      return results.map(({ canWrite, isExpected, ...agent }) => ({
        ...agent,
        canWrite: canWrite === 1,
        isExpected: isExpected === 1,
      }));
    },
  }),

  accountChange({
    name: 'set_language',
    description:
      'Set the language the person reads ypuf in: en for English, or zh for Simplified Chinese. What goes to a tenant, a county, or an accountant stays in English.',
    input: z.strictObject({ language: z.enum(LANGUAGE_IDS) }),
    access: 'write',
    async change(ctx, { language }) {
      const { userId } = ctx.actor;
      return {
        statements: [
          ctx.db
            .prepare(
              `INSERT INTO account_languages (user_id, language) VALUES (?1, ?2)
               ON CONFLICT (user_id) DO UPDATE SET language = ?2`,
            )
            .bind(userId, language),
        ],
        refused: notFound('account'),
        summary: `Change the language to ${LANGUAGES[language]}`,
        targetId: userId,
        result: { language },
      };
    },
  }),

  accountChange({
    name: 'create_agent_login',
    description:
      'Make a login for an AI that has no place to add a connector. Its password is only shown once, for the person to save in the AI’s vault.',
    input: z.strictObject({
      name: line(60).describe('What the AI is called, such as "Instinct"'),
      canWrite: z.boolean().describe('False: it can only look'),
    }),
    access: 'person',
    async change(ctx, given) {
      const { login, statement } = await newAgentLogin(ctx, { userId: ctx.actor.userId, ...given });
      return {
        statements: [statement],
        refused: notFound('account'),
        summary: `Make a login for ${login.name}`,
        targetId: login.id,
        result: login,
      };
    },
  }),

  accountChange({
    name: 'disconnect_agent',
    description: 'Cut off an AI agent at once.',
    input: z.strictObject({ agentId: z.string().min(1).max(64) }),
    access: 'person',
    async change(ctx, { agentId }) {
      const { userId } = ctx.actor;
      const keyName = await ctx.db
        .prepare('SELECT name FROM agent_keys WHERE id = ? AND user_id = ?')
        .bind(agentId, userId)
        .first<string>('name');
      if (keyName !== null) {
        return {
          statements: [
            ctx.db.prepare('DELETE FROM agent_keys WHERE id = ? AND user_id = ?').bind(agentId, userId),
          ],
          refused: notFound('agent'),
          summary: `Disconnect ${keyName}`,
          targetId: agentId,
          result: { disconnected: true },
        };
      }
      const agent = await ctx.db
        .prepare(
          `SELECT c.clientId, c.name FROM oauthConsent consent JOIN oauthClient c ON c.clientId = consent.clientId
           WHERE consent.id = ? AND consent.userId = ?`,
        )
        .bind(agentId, userId)
        .first<{ clientId: string; name: string | null }>();
      if (!agent) throw notFound('agent');
      const forget = (table: 'oauthConsent' | 'oauthRefreshToken' | 'oauthAccessToken') =>
        ctx.db.prepare(`DELETE FROM ${table} WHERE clientId = ? AND userId = ?`).bind(agent.clientId, userId);
      return {
        statements: [forget('oauthConsent'), forget('oauthRefreshToken'), forget('oauthAccessToken')],
        refused: notFound('agent'),
        summary: `Disconnect ${agent.name ?? 'an agent'}`,
        targetId: agentId,
        result: { disconnected: true },
      };
    },
  }),

  accountChange({
    name: 'delete_account',
    description:
      "Permanently delete this account and every cluster no one else is in. Properties added to other people's clusters stay with them.",
    input: z.strictObject({}),
    access: 'person',
    async change(ctx) {
      const { userId } = ctx.actor;
      return {
        statements: [
          ctx.db
            .prepare(
              `DELETE FROM "user" WHERE id = ?1 AND NOT EXISTS (
                 SELECT 1 FROM memberships mine WHERE mine.user_id = ?1 AND mine.role = 'admin'
                   AND EXISTS (SELECT 1 FROM memberships o WHERE o.cluster_id = mine.cluster_id AND o.user_id <> ?1)
                   AND NOT EXISTS (SELECT 1 FROM memberships o WHERE o.cluster_id = mine.cluster_id
                                   AND o.user_id <> ?1 AND o.role = 'admin'))`,
            )
            .bind(userId),
          ctx.db.prepare(
            'DELETE FROM clusters WHERE NOT EXISTS (SELECT 1 FROM memberships m WHERE m.cluster_id = clusters.id)',
          ),
          ctx.db.prepare('DELETE FROM activity_log WHERE user_id IS NULL AND cluster_id IS NULL'),
        ],
        refused: new AppError(
          'conflict',
          'You are the only admin of a cluster other people use. Make someone else an admin, or delete the cluster.',
        ),
        summary: 'Delete account',
        targetId: userId,
        afterwards: () => sweepDeletedFiles(ctx.db, ctx.files, ctx.now),
        result: { deleted: true },
      };
    },
  }),
];
