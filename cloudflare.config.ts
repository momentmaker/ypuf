import { bindings, defineConfig, triggers } from 'cf/config';

/** The database `cf d1 create` made for you. This placeholder is enough on your own computer. */
export const DATABASE_ID = '00000000-0000-4000-8000-000000000000';

export default defineConfig({
  worker: {
    name: 'ypuf',
    compatibilityDate: '2026-12-01',
    compatibilityFlags: ['nodejs_compat'],
    entrypoint: 'src/server/index.ts',
    observability: { enabled: true },
    // Only these addresses reach the server. Everything else is the website.
    assets: {
      notFoundHandling: 'single-page-application',
      runWorkerFirst: ['/api/*', '/mcp', '/.well-known/*'],
    },
    // Hourly: backs up whoever is due, and removes the bytes of deleted files and expired upload links.
    triggers: [triggers.scheduled({ schedule: '17 * * * *' })],
    env: {
      APP_URL: bindings.text('http://localhost:8787'),
      BETTER_AUTH_SECRET: bindings.secret(),
      // Properties each account may hold. "unlimited" suits a self-hosted install.
      PROPERTY_LIMIT: bindings.text('3'),
      STORAGE_LIMIT_MB: bindings.text('1024'),
      // Shared by everyone's automatic backups. Cloudflare's free plan allows 50 requests to other sites at a time.
      BACKUP_REQUESTS_PER_HOUR: bindings.text('40'),
      // Shown to people who reach a limit. Change it to your own if you host ypuf yourself.
      CONTACT_EMAIL: bindings.text('upgrade@ypuf.com'),
      EMAIL_FROM: bindings.text('ypuf@localhost'),
      DB: bindings.d1({ name: 'ypuf', id: DATABASE_ID }),
      FILES: bindings.r2({ name: 'ypuf-files' }),
      EMAIL: bindings.sendEmail({}),
    },
  },
});
