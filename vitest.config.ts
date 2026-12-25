import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      config: true,
      miniflare: {
        bindings: {
          TEST_MIGRATIONS: await readD1Migrations('./migrations'),
          TEST_COUNTY_MIGRATIONS: await readD1Migrations('./counties/migrations'),
          BETTER_AUTH_SECRET: 'test-secret-that-is-long-enough-to-be-accepted',
          // A key in .dev.vars would send test receipts to Claude.
          ANTHROPIC_API_KEY: '',
          RENTCAST_API_KEY: '',
          CONTACT_EMAIL: 'more@example.com',
          INBOX_DOMAIN: 'in.example.com',
          RUN_BY: '',
          LAW_OF: '',
        },
      },
    })),
  ],
  test: {
    include: ['test/**/*.test.ts'],
    setupFiles: ['./test/apply-migrations.ts'],
    css: true,
    // Only for a test that hangs. GitHub's machines sometimes take five seconds for one that is quick here.
    testTimeout: 15_000,
  },
});
