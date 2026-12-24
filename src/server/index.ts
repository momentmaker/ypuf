import { createApp, type Env } from './app.ts';
import { emailSender } from './email.ts';
import { removeExpiredUploadLinks, sweepDeletedFiles } from './files.ts';

const app = createApp({
  sendEmail: (env, message) => {
    const send = emailSender({
      resendKey: env.RESEND_API_KEY,
      from: env.EMAIL_FROM,
      backup: async (email) => {
        await env.EMAIL.send({ from: { email: env.EMAIL_FROM, name: 'ypuf' }, ...email });
      },
    });
    return send(message);
  },
});

export default {
  fetch: app.fetch,
  async scheduled(_controller, env) {
    await sweepDeletedFiles(env.DB, env.FILES);
    await removeExpiredUploadLinks(env.DB, new Date());
  },
} satisfies ExportedHandler<Env>;
