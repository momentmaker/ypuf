import { createApp, type Env } from './app.ts';
import { backUpWhoeverIsDue } from './backup.ts';
import { emailSender, senderName } from './email.ts';
import { removeExpiredUploadLinks, sweepDeletedFiles } from './files.ts';
import { receiveEmail } from './inbox.ts';
import { readSettings } from './settings.ts';
import { checkTaxes } from './taxes/checks.ts';
import { createVault } from './vault.ts';

const app = createApp({
  sendEmail: (env, message) => {
    const send = emailSender({
      resendKey: env.RESEND_API_KEY,
      from: env.EMAIL_FROM,
      backup: async ({ fromName, ...email }) => {
        await env.EMAIL.send({ from: { email: env.EMAIL_FROM, name: senderName(fromName) }, ...email });
      },
    });
    return send(message);
  },
});

export default {
  fetch: app.fetch,
  async email(message, env) {
    await receiveEmail(
      { db: env.DB, files: env.FILES, settings: readSettings(env), now: new Date() },
      message,
    );
  },
  async scheduled(_controller, env) {
    const now = new Date();
    const chores = await Promise.allSettled([
      sweepDeletedFiles(env.DB, env.FILES),
      removeExpiredUploadLinks(env.DB, now),
      checkTaxes(env.DB, env.COUNTIES ?? null, now),
      backUpWhoeverIsDue(
        {
          db: env.DB,
          files: env.FILES,
          now,
          vault: createVault(env.BETTER_AUTH_SECRET),
          sendToBucket: (request) => fetch(request),
        },
        readSettings(env).backupRequestsPerHour,
      ),
    ]);
    const failures = chores.flatMap((chore) => (chore.status === 'rejected' ? [chore.reason] : []));
    if (failures.length > 0) throw new AggregateError(failures, 'Some hourly chores failed');
  },
} satisfies ExportedHandler<Env>;
