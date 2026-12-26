import { z } from 'zod';
import { MS_PER_DAY } from '../../shared/dates.ts';
import type { PageNeed } from '../../shared/home.ts';
import type { DueMessage } from '../../shared/house-rules.ts';
import type { Letter } from '../../shared/letters.ts';
import type { Message } from '../../shared/records.ts';
import type { ClusterContext } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import { type Change, clusterChange, clusterRead } from '../operation.ts';
import { applyChange } from '../run.ts';
import { id, line, paragraph } from './fields.ts';
import { messageRules } from './house-rules.ts';
import {
  addressesOf,
  findLease,
  IS_WAITING_FOR_YES,
  type LeaseRow,
  leaseClusterOf,
  type MessageRow,
  phonesOf,
  presentMessage,
  SELECT_MESSAGE,
  tenantNames,
  tenantsOf,
  withoutPhone,
} from './leases.ts';
import { MINE, type NeedSource } from './needs.ts';
import { assignments, clusterOf, withoutUndefined } from './sql.ts';
import { messagesDue, ruleForMessage, usualInput, writeUsual } from './usual-messages.ts';

/** Enough for twenty rentals. It keeps ypuf from being useful for spam. */
const EMAILS_A_DAY = 30;

const textFields = { subject: line(200), body: paragraph };

const alreadySent = () => new AppError('conflict', 'This message was already sent.');

export async function messageIfAny(ctx: ClusterContext, messageId: string): Promise<Message | null> {
  const row = await ctx.db
    .prepare(`${SELECT_MESSAGE} WHERE id = ? AND cluster_id = ?`)
    .bind(messageId, ctx.clusterId)
    .first<MessageRow>();
  return row && presentMessage(row);
}

async function findMessage(ctx: ClusterContext, messageId: string): Promise<Message> {
  const message = await messageIfAny(ctx, messageId);
  if (!message) throw notFound('message');
  return message;
}

interface Sender {
  name: string;
  email: string;
}

/** The message is marked as sent before it goes out, so that two people who press Send send it once. */
async function deliver(ctx: ClusterContext, message: Message): Promise<void> {
  const sender = await ctx.db
    .prepare('SELECT name, email FROM "user" WHERE id = ?')
    .bind(ctx.actor.userId)
    .first<Sender>();
  if (!sender) throw notFound('account');
  try {
    await ctx.sendEmail({
      to: message.to,
      subject: message.subject,
      text: message.body,
      fromName: sender.name || sender.email,
      replyTo: sender.email,
    });
  } catch (error) {
    console.error('A message to a tenant did not go out', error instanceof Error ? error.name : 'unknown');
    await markUnsent(ctx, message);
    throw new AppError('unavailable', 'The email didn’t go out. The message is still here. Try again later.');
  }
}

async function markUnsent(ctx: ClusterContext, { id: messageId, subject }: Message): Promise<void> {
  const change = {
    statements: [
      ctx.db
        .prepare('UPDATE messages SET sent_at = NULL, sent_by = NULL WHERE id = ? AND cluster_id = ?')
        .bind(messageId, ctx.clusterId),
    ] as [D1PreparedStatement],
    refused: notFound('message'),
    summary: `Take back “${subject}”, because the email didn’t go out`,
    targetId: messageId,
    result: null,
  };
  await applyChange(ctx, 'send_message', change, ctx.clusterId);
}

/** A message nobody has sent. Once an agent asks to send it, the request is what needs the owner. */
export const messageNeeds: NeedSource = {
  statement: (ctx) =>
    ctx.db
      .prepare(
        `SELECT messages.id, l.id AS recordId, l.property_id AS propertyId, subject AS title,
                messages.created_at AS since
         FROM messages JOIN leases l ON l.id = messages.lease_id
         WHERE messages.cluster_id IN (${MINE}) AND sent_at IS NULL
           AND NOT ${IS_WAITING_FOR_YES}`,
      )
      .bind(ctx.actor.userId, ctx.now.toISOString()),
  read: (rows) =>
    (
      rows as Pick<PageNeed & { propertyId: string }, 'id' | 'recordId' | 'propertyId' | 'title' | 'since'>[]
    ).map((row) => ({ kind: 'message', amount: null, due: null, ...row })),
};

function draft(
  ctx: ClusterContext,
  lease: LeaseRow,
  { subject, body }: Letter,
  aboutFreeze: string | null = null,
): Change<{ id: string }> {
  const tenants = tenantsOf(lease);
  const messageId = crypto.randomUUID();
  return {
    statements: [
      ctx.db
        .prepare(
          `INSERT INTO messages (id, cluster_id, lease_id, subject, body, to_json, phones_json, about_freeze, agent_name,
                                 created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          messageId,
          ctx.clusterId,
          lease.id,
          subject,
          body,
          JSON.stringify(addressesOf(tenants)),
          JSON.stringify(phonesOf(tenants)),
          aboutFreeze,
          ctx.actor.agentName,
          ctx.now.toISOString(),
        ),
    ],
    refused: notFound('lease'),
    summary: `Write “${subject}” to ${tenantNames(tenants)}`,
    targetId: messageId,
    result: { id: messageId },
  };
}

export const messageOperations = [
  clusterRead({
    name: 'preview_messages',
    description:
      'See what ypuf would email to tenants under some rules. It shows who, and every word, as of right now, before the owner turns them on. Sends nothing.',
    input: z.strictObject({ clusterId: id, ...messageRules }),
    role: 'viewer',
    findCluster: async (_db, input) => input.clusterId,
    async read(ctx, { clusterId: _, ...rules }): Promise<DueMessage[]> {
      const due = await messagesDue(ctx, { repairs: null, ...rules });
      return due.map(({ about: __, ...message }) => message);
    },
  }),

  clusterChange({
    name: 'draft_message',
    description:
      'Write a message to the tenants of a lease. It can be a rent reminder, a renewal offer, or the letter that goes with a deposit. Nothing is sent until the owner sends it, or approves send_message. Keep it kind and factual, and never threaten.',
    input: z.strictObject({ leaseId: id, ...textFields }),
    role: 'manager',
    findCluster: (db, input) => leaseClusterOf(db, input.leaseId),
    access: 'write',
    change: async (ctx, { leaseId, ...letter }) => draft(ctx, await findLease(ctx, leaseId), letter),
  }),

  clusterChange({
    name: 'draft_usual_message',
    description:
      'Let ypuf write one of its own messages to the tenants, from what the books say now. That can be a reminder that rent is open, who comes to do a repair and when, or how to get ready for a hard freeze. send_message and text_message can send these without asking when the house rules say so, as long as nobody changed a word. If the books change first, write a new one.',
    input: z.strictObject(usualInput),
    role: 'manager',
    findCluster: (db, input) => leaseClusterOf(db, input.leaseId),
    access: 'write',
    async change(ctx, { leaseId, about }) {
      const { lease, letter, aboutFreeze } = await writeUsual(ctx, leaseId, about);
      return draft(ctx, lease, letter, aboutFreeze);
    },
  }),

  clusterChange({
    name: 'update_message',
    description:
      'Change a message that is not sent yet. An agent can’t change one while a person is being asked to send it.',
    input: z.strictObject({ messageId: id, ...z.object(textFields).partial().shape }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'messages', input.messageId),
    access: 'write',
    async change(ctx, { messageId, ...fields }) {
      const { set, values } = assignments(withoutUndefined(fields));
      const before = await findMessage(ctx, messageId);
      return {
        statements: [
          ctx.db
            .prepare(
              `UPDATE messages SET ${set} WHERE id = ? AND cluster_id = ? AND sent_at IS NULL
                 AND NOT (? AND ${IS_WAITING_FOR_YES})`,
            )
            .bind(
              ...values,
              messageId,
              ctx.clusterId,
              Number(ctx.actor.agentName !== null),
              ctx.now.toISOString(),
            ),
        ],
        refused: new AppError(
          'conflict',
          'This message was already sent, or someone is being asked to send it as it is.',
        ),
        summary: `Edit “${before.subject}”`,
        targetId: messageId,
        before,
        result: { id: messageId },
      };
    },
  }),

  clusterChange({
    name: 'send_message',
    description:
      'Email a message to the tenants, in the name of the person who sends it. Answers go to that person’s own email address. The owner has to approve it, unless their house rules cover it.',
    input: z.strictObject({ messageId: id }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'messages', input.messageId),
    access: 'approval',
    houseRule: async (ctx, { messageId }) => ruleForMessage(ctx, await findMessage(ctx, messageId)),
    async change(ctx, { messageId }) {
      const message = await findMessage(ctx, messageId);
      if (message.to.length === 0) {
        throw new AppError('invalid_input', 'No tenant on this lease has an email address yet.');
      }
      const now = ctx.now.toISOString();
      const aDayAgo = new Date(ctx.now.getTime() - MS_PER_DAY).toISOString();
      return {
        statements: [
          ctx.db
            .prepare(
              `UPDATE messages SET sent_at = ?1, sent_by = 'email'
               WHERE id = ?2 AND cluster_id = ?3 AND sent_at IS NULL AND ?4 > (
                 SELECT count(*) FROM messages AS sent
                 WHERE sent.cluster_id IN (SELECT cluster_id FROM memberships WHERE user_id = ?5)
                   AND sent.sent_by = 'email' AND sent.sent_at > ?6)`,
            )
            .bind(now, messageId, ctx.clusterId, EMAILS_A_DAY, ctx.actor.userId, aDayAgo),
        ],
        refused:
          message.sentAt === null
            ? new AppError('limit_reached', `ypuf sends up to ${EMAILS_A_DAY} messages a day. Try tomorrow.`)
            : alreadySent(),
        summary: `Email “${message.subject}” to ${message.to.join(' and ')}`,
        targetId: messageId,
        afterwards: () => deliver(ctx, message),
        result: { id: messageId, sentTo: message.to },
      };
    },
  }),

  clusterChange({
    name: 'text_message',
    description:
      'Get the names, phone numbers, and exact words to text a message to the tenants yourself. ypuf has no phone, so only use this when your line can text people other than your own person, and call it right before you do. Send each person exactly these words. ypuf notes it as sent. noPhone names the tenants without a number, who get nothing. The owner has to approve it, unless their house rules cover it. Once they said yes, get_approval has the words in message.body and the numbers in message.phones.',
    input: z.strictObject({ messageId: id }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'messages', input.messageId),
    access: 'approval',
    houseRule: async (ctx, { messageId }) => ruleForMessage(ctx, await findMessage(ctx, messageId)),
    async change(ctx, { messageId }) {
      const { subject, body, phones, leaseId } = await findMessage(ctx, messageId);
      if (phones.length === 0) {
        throw new AppError('invalid_input', 'No tenant on this lease has a phone number yet.');
      }
      return {
        statements: [
          ctx.db
            .prepare(
              `UPDATE messages SET sent_at = ?, sent_by = 'self', is_text = 1
               WHERE id = ? AND cluster_id = ? AND sent_at IS NULL`,
            )
            .bind(ctx.now.toISOString(), messageId, ctx.clusterId),
        ],
        refused: alreadySent(),
        summary: `Text “${subject}” to ${phones.map(({ name, phone }) => `${name} at ${phone}`).join(' and ')}`,
        targetId: messageId,
        result: {
          id: messageId,
          texts: phones.map((one) => ({ ...one, body })),
          noPhone: withoutPhone(tenantsOf(await findLease(ctx, leaseId))),
        },
      };
    },
  }),

  clusterChange({
    name: 'mark_message_sent',
    description:
      'Note that the owner sent this message themselves, such as by text or letter. ypuf sends nothing.',
    input: z.strictObject({ messageId: id }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'messages', input.messageId),
    access: 'write',
    async change(ctx, { messageId }) {
      const { subject } = await findMessage(ctx, messageId);
      return {
        statements: [
          ctx.db
            .prepare(
              `UPDATE messages SET sent_at = ?, sent_by = 'self'
               WHERE id = ? AND cluster_id = ? AND sent_at IS NULL`,
            )
            .bind(ctx.now.toISOString(), messageId, ctx.clusterId),
        ],
        refused: alreadySent(),
        summary: `Mark “${subject}” as sent`,
        targetId: messageId,
        result: { id: messageId },
      };
    },
  }),

  clusterChange({
    name: 'delete_message',
    description: 'Delete a message. One that was sent stays, because it is part of the record.',
    input: z.strictObject({ messageId: id }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'messages', input.messageId),
    access: 'approval',
    async change(ctx, { messageId }) {
      const before = await findMessage(ctx, messageId);
      return {
        statements: [
          ctx.db
            .prepare('DELETE FROM messages WHERE id = ? AND cluster_id = ? AND sent_at IS NULL')
            .bind(messageId, ctx.clusterId),
        ],
        refused: new AppError('conflict', 'A message that was sent stays in the records.'),
        summary: `Delete “${before.subject}”`,
        targetId: messageId,
        before,
        result: { deleted: true },
      };
    },
  }),
];
