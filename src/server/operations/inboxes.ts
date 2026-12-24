import { z } from 'zod';
import { inboxAddress } from '../../shared/inbox.ts';
import type { Inbox } from '../../shared/records.ts';
import { AppError } from '../errors.ts';
import { LIVE_INBOX, newInboxToken } from '../inbox.ts';
import { clusterChange, clusterRead } from '../operation.ts';
import { id } from './fields.ts';

const input = z.strictObject({ clusterId: id });
const findCluster = async (_db: D1Database, { clusterId }: z.infer<typeof input>) => clusterId;

export const inboxOperations = [
  clusterRead({
    name: 'get_inbox',
    description:
      'Get the address where the owner can email receipts. Attached PDFs and photos wait in the mailbox to be filed. The address is null when nobody has turned it on, and isAvailable is false when this ypuf cannot receive email. Anyone who has the address can add receipts, so share it only with the owner.',
    input,
    role: 'manager',
    findCluster,
    async read(ctx): Promise<Inbox> {
      const { inboxDomain } = ctx.settings;
      const inbox = await ctx.db
        .prepare(`SELECT i.token, i.last_email_at AS lastEmailAt ${LIVE_INBOX} WHERE i.cluster_id = ?`)
        .bind(ctx.clusterId)
        .first<{ token: string; lastEmailAt: string | null }>();
      return {
        isAvailable: inboxDomain !== null,
        address: inbox && inboxDomain ? inboxAddress(inbox.token, inboxDomain) : null,
        lastEmailAt: inbox?.lastEmailAt ?? null,
      };
    },
  }),

  clusterChange({
    name: 'replace_inbox',
    description:
      'Make an address for emailing receipts, or swap the one there is for a new one. The old address stops working right away.',
    input,
    role: 'manager',
    findCluster,
    access: 'approval',
    async change(ctx, { clusterId }) {
      const { inboxDomain } = ctx.settings;
      if (inboxDomain === null) throw new AppError('unavailable', 'This ypuf isn’t set up to receive email.');
      const token = newInboxToken();
      const isThere = await ctx.db
        .prepare('SELECT 1 FROM inboxes WHERE cluster_id = ?')
        .bind(clusterId)
        .first();
      return {
        statements: [
          ctx.db
            .prepare(
              `INSERT INTO inboxes (cluster_id, token, account_id, created_at) VALUES (?, ?, ?, ?)
               ON CONFLICT (cluster_id) DO UPDATE SET token = excluded.token, account_id = excluded.account_id,
                 created_at = excluded.created_at, last_email_at = NULL`,
            )
            .bind(clusterId, token, ctx.actor.userId, ctx.now.toISOString()),
        ],
        refused: new AppError('conflict', 'That didn’t work. Try again.'),
        summary: isThere ? 'Replace the address for emailed receipts' : 'Turn on emailed receipts',
        targetId: clusterId,
        result: { address: inboxAddress(token, inboxDomain) },
      };
    },
  }),

  clusterChange({
    name: 'turn_off_inbox',
    description: 'Stop taking receipts by email. What already came in stays.',
    input,
    role: 'manager',
    findCluster,
    access: 'approval',
    async change(ctx, { clusterId }) {
      return {
        statements: [ctx.db.prepare('DELETE FROM inboxes WHERE cluster_id = ?').bind(clusterId)],
        refused: new AppError('conflict', 'Emailed receipts are already off.'),
        summary: 'Turn off emailed receipts',
        targetId: clusterId,
        result: { isOff: true },
      };
    },
  }),
];
