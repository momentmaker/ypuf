import { createApp, type Env } from './app.ts';
import { removeExpiredUploadLinks, sweepDeletedFiles } from './files.ts';

const app = createApp({
  sendEmail: async (env, { to, subject, text }) => {
    await env.EMAIL.send({ from: { email: env.EMAIL_FROM, name: 'ypuf' }, to, subject, text });
  },
});

export default {
  fetch: app.fetch,
  async scheduled(_controller, env) {
    await sweepDeletedFiles(env.DB, env.FILES);
    await removeExpiredUploadLinks(env.DB, new Date());
  },
} satisfies ExportedHandler<Env>;
