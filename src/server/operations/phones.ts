import { z } from 'zod';
import { t } from '../../shared/translate.ts';
import type { AccountContext } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import { languageOfAccount } from '../language.ts';
import { accountChange, accountRead } from '../operation.ts';
import { addressTo, type PhoneAddress, sendToPhone } from '../phones.ts';
import { isTimeZone } from '../time-zones.ts';
import { pushKey } from '../web-push.ts';

const MOST_PHONES = 10;

/** The companies behind Chrome, Safari, Firefox, and Edge. ypuf writes to nobody else's server. */
const PUSH_SERVICES = [
  'googleapis.com',
  'google.com',
  'push.apple.com',
  'push.services.mozilla.com',
  'notify.windows.com',
];

function isPushService(address: string): boolean {
  const { protocol, hostname } = new URL(address);
  return protocol === 'https:' && PUSH_SERVICES.some((service) => hostname.endsWith(`.${service}`));
}

const endpoint = z
  .url()
  .max(1000)
  .refine(isPushService, 'ypuf can’t send notifications to this browser.')
  .describe('Where the company behind the browser takes messages for it');

const base64Url = (length: number) => z.string().regex(new RegExp(`^[\\w-]{${length}}$`));

/** The person looks at the phone that asks, so it shows right away that it works. */
async function sayHello(ctx: AccountContext, phone: PhoneAddress, timeZone: string): Promise<void> {
  const { userId } = ctx.actor;
  const language = await languageOfAccount(ctx.db, userId);
  const outgoing = await addressTo(ctx, { userId, timeZone, language }, () => ({
    title: t`It works`,
    body: t`This is how ypuf tells you on this device.`,
    path: '/',
  }));
  const isKnown = await sendToPhone(ctx, await pushKey(ctx), phone, outgoing).catch((error: unknown) => {
    console.error('A first notification did not go out', error instanceof Error ? error.message : 'unknown');
    throw new AppError('unavailable', 'ypuf can’t reach this browser right now. Try again in a minute.');
  });
  if (!isKnown)
    throw new AppError('conflict', 'This browser isn’t ready for notifications yet. Try again in a minute.');
}

export const phoneOperations = [
  accountRead({
    name: 'get_notifications',
    description:
      'Whether one of the person’s own browsers shows notifications from ypuf, and the key it takes them with.',
    input: z.strictObject({ endpoint: z.string().max(1000).nullable() }),
    access: 'person',
    async read(ctx, { endpoint: address }): Promise<{ publicKey: string; isOn: boolean }> {
      const [{ publicKey }, found] = await Promise.all([
        pushKey(ctx),
        ctx.db
          .prepare('SELECT 1 FROM phones WHERE endpoint = ? AND user_id = ?')
          .bind(address, ctx.actor.userId)
          .first(),
      ]);
      return { publicKey, isOn: found !== null };
    },
  }),

  accountChange({
    name: 'turn_on_notifications',
    description: 'Show notifications in the browser that the person is using.',
    input: z.strictObject({
      endpoint,
      publicKey: base64Url(87),
      authSecret: base64Url(22),
      timeZone: z.string().max(64).refine(isTimeZone),
      replaces: z.string().max(1000).optional().describe('The address this browser had before'),
      isQuiet: z
        .boolean()
        .default(false)
        .describe('Leaves out the first notification, which shows that it works'),
    }),
    access: 'person',
    async change(ctx, { replaces, isQuiet, timeZone, ...phone }) {
      if (ctx.settings.isDemo) throw new AppError('forbidden', 'A demo sends no notifications.');
      const { userId } = ctx.actor;
      return {
        statements: [
          ctx.db
            .prepare(
              `INSERT INTO phones (id, user_id, endpoint, public_key, auth_secret, time_zone, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, public_key = excluded.public_key,
                 auth_secret = excluded.auth_secret, time_zone = excluded.time_zone`,
            )
            .bind(
              crypto.randomUUID(),
              userId,
              phone.endpoint,
              phone.publicKey,
              phone.authSecret,
              timeZone,
              ctx.now.toISOString(),
            ),
          ctx.db
            .prepare('DELETE FROM phones WHERE user_id = ? AND endpoint = ?')
            .bind(userId, replaces ?? ''),
          ctx.db
            .prepare(
              `DELETE FROM phones WHERE user_id = ?1 AND id NOT IN (
                 SELECT id FROM phones WHERE user_id = ?1 ORDER BY created_at DESC, rowid DESC LIMIT ${MOST_PHONES})`,
            )
            .bind(userId),
        ],
        refused: notFound('person'),
        summary: null,
        targetId: userId,
        // A switch that is on and does nothing is worse than one that stays off.
        ...(!isQuiet && { beforehand: () => sayHello(ctx, phone, timeZone) }),
        result: { isOn: true },
      };
    },
  }),

  accountChange({
    name: 'turn_off_notifications',
    description: 'Stop notifications in one of the person’s own browsers.',
    input: z.strictObject({ endpoint: z.string().max(1000) }),
    access: 'person',
    async change(ctx, { endpoint: address }) {
      const { userId } = ctx.actor;
      return {
        statements: [
          ctx.db.prepare('DELETE FROM phones WHERE endpoint = ? AND user_id = ?').bind(address, userId),
        ],
        refused: new AppError('conflict', 'Notifications are already off in this browser.'),
        summary: null,
        targetId: userId,
        result: { isOn: false },
      };
    },
  }),
];
