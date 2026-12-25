import { bindings, defineConfig, triggers } from 'cf/config';
import { hasLocalSecret, ON_THIS_COMPUTER, readHosting } from './scripts/hosting.ts';

/** An install's own settings are in hosting.json, which git ignores. docs/self-hosting.md explains them. */
export default defineConfig(({ mode }) => {
  const hosting = (mode === 'production' && readHosting()) || ON_THIS_COMPUTER;
  const { hostname } = new URL(hosting.address);
  const isOnOwnDomain = hostname !== 'localhost' && !hostname.endsWith('.workers.dev');
  return {
    worker: {
      name: hosting.name,
      compatibilityDate: '2026-12-01',
      compatibilityFlags: ['nodejs_compat'],
      entrypoint: 'src/server/index.ts',
      observability: { enabled: true },
      ...(hosting.runNear && { placement: { region: hosting.runNear } }),
      domains: isOnOwnDomain ? [hostname] : [],
      // Cloudflare serves the files of the website. These addresses, and any that isn't a file, reach the server.
      assets: {
        notFoundHandling: 'none',
        runWorkerFirst: ['/api/*', '/mcp', '/agents.md', '/agent', '/agent/*', '/.well-known/*'],
      },
      // Hourly: backs up whoever is due, and removes the bytes of deleted files and expired upload links.
      triggers: [
        triggers.scheduled({ schedule: '17 * * * *' }),
        // The name is INBOX_NAME in src/server/inbox.ts. The dev server won't serve a file that is imported here.
        ...(hosting.inboxDomain ? [triggers.email({ addresses: [`receipts@${hosting.inboxDomain}`] })] : []),
      ],
      env: {
        APP_URL: bindings.text(hosting.address),
        EMAIL_FROM: bindings.text(hosting.emailFrom),
        PEOPLE: bindings.text(hosting.people),
        OPENING_SOON: bindings.text(hosting.isOpeningSoon),
        CONTACT_EMAIL: bindings.text(hosting.contactEmail),
        INBOX_DOMAIN: bindings.text(hosting.inboxDomain),
        SOURCE_URL: bindings.text(hosting.sourceUrl),
        RUN_BY: bindings.text(hosting.runBy),
        LAW_OF: bindings.text(hosting.lawOf),
        DEMO: bindings.text(hosting.isDemo),
        PROPERTY_LIMIT: bindings.text(hosting.propertyLimit),
        STORAGE_LIMIT_MB: bindings.text(hosting.storageLimitMb),
        BACKUP_REQUESTS_PER_HOUR: bindings.text(hosting.backupRequestsPerHour),
        RECEIPT_READS_PER_MONTH: bindings.text(hosting.receiptReadsPerMonth),
        RENT_LOOKUPS_PER_MONTH: bindings.text(hosting.rentLookupsPerMonth),
        BETTER_AUTH_SECRET: bindings.secret(),
        // Every secret here is required, so these only show up once they're there. Online they come from the secrets file.
        ...(mode !== 'production' &&
          hasLocalSecret('ANTHROPIC_API_KEY') && { ANTHROPIC_API_KEY: bindings.secret() }),
        ...(mode !== 'production' &&
          hasLocalSecret('RENTCAST_API_KEY') && { RENTCAST_API_KEY: bindings.secret() }),
        DB: bindings.d1({ name: hosting.name, id: hosting.databaseId }),
        ...(hosting.countiesDatabaseId && {
          COUNTIES: bindings.d1({ name: `${hosting.name}-counties`, id: hosting.countiesDatabaseId }),
        }),
        // Anyone may look up an address on /check, so each visitor gets a few a minute.
        CHECKS: bindings.rateLimit({ namespace: '1', simple: { limit: 10, period: 60 } }),
        FILES: bindings.r2({ name: `${hosting.name}-files` }),
        IMAGES: bindings.images(),
        EMAIL: bindings.sendEmail({}),
        ASSETS: bindings.assets(),
      },
    },
  };
});
