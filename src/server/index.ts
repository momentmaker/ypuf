import { createApp } from './app.ts';
import { forgetOldApplications } from './applying.ts';
import { payDueBills } from './autopay.ts';
import { backUpWhoeverIsDue } from './backup.ts';
import { type AppDependencies, baseContext, demoContext, type Env } from './base-context.ts';
import { removeOldGuests } from './demo/guests.ts';
import { refreshSample } from './demo/sample.ts';
import { emailSender, senderName } from './email.ts';
import { forgetOldDeletedFiles, removeExpiredUploadLinks, sweepDeletedFiles } from './files.ts';
import { fileReceipts } from './filing.ts';
import { sendWhatRulesAllow } from './house-messages.ts';
import { receiveEmail } from './inbox.ts';
import { forgetOldNotes } from './operations/ai-changes.ts';
import { forgetUnconfirmed, sendDueReminders } from './reminders.ts';
import { sendDueReports } from './report-emails.ts';
import { readSettings } from './settings.ts';
import { finishWhatIsSigned } from './signing.ts';
import { remindWhoHasNotSigned } from './signing-reminders.ts';
import { addTaxBills } from './taxes/bills.ts';
import { checkTaxes } from './taxes/checks.ts';
import { createVault } from './vault.ts';
import { forgetOldVisits } from './visits.ts';
import { askNationalWeatherService, checkWeather } from './weather/service.ts';

const dependencies: AppDependencies = {
  sendEmail: (env, message) => {
    const send = emailSender({
      resendKey: env.RESEND_API_KEY,
      from: env.EMAIL_FROM,
      backup: async ({ fromName, attachments = [], ...email }) => {
        await env.EMAIL.send({
          from: { email: env.EMAIL_FROM, name: senderName(fromName) },
          ...email,
          attachments: attachments.map((file) => ({ ...file, disposition: 'attachment' as const })),
        });
      },
    });
    return send(message);
  },
  readPicture: async (env, name) => {
    const response = await env.ASSETS.fetch(new URL(`/demo/${name}`, env.APP_URL));
    return response.ok ? response.body : null;
  },
  readWebsite: (env, headers) => env.ASSETS.fetch(new URL('/', env.APP_URL), { headers }),
  askWeather: askNationalWeatherService,
  sendToPushService: (request) => fetch(request),
};

const app = createApp(dependencies);

function demoChores(env: Env, now: Date): Promise<void>[] {
  if (!readSettings(env).isDemo) return [];
  return [removeOldGuests(env.DB, now), refreshSample(demoContext(env, dependencies))];
}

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
      ...demoChores(env, now),
      forgetOldDeletedFiles(env.DB, now).then(() => sweepDeletedFiles(env.DB, env.FILES, now)),
      removeExpiredUploadLinks(env.DB, now),
      forgetOldVisits(env.DB, now),
      forgetOldNotes(env.DB, now),
      forgetOldApplications(env.DB, now),
      checkTaxes(env.DB, env.COUNTIES ?? null, now),
      addTaxBills(baseContext(env, dependencies)),
      payDueBills(baseContext(env, dependencies)),
      fileReceipts(baseContext(env, dependencies)),
      checkWeather(baseContext(env, dependencies)),
      sendWhatRulesAllow(baseContext(env, dependencies)),
      sendDueReports(baseContext(env, dependencies)),
      forgetUnconfirmed(env.DB, now),
      finishWhatIsSigned(baseContext(env, dependencies)),
      remindWhoHasNotSigned(baseContext(env, dependencies)),
      sendDueReminders(baseContext(env, dependencies)),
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
