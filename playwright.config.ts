import { defineConfig, devices } from '@playwright/test';

/** The demo and a regular ypuf can't run at the same time, so `pnpm e2e` goes through one after the other. */
const isDemo = process.env.DEMO === 'on';
const isOnGitHub = process.env.CI !== undefined;
const ADDRESS = 'http://localhost:8787';

export default defineConfig({
  testDir: isDemo ? 'e2e/demo' : 'e2e/landlord',
  fullyParallel: true,
  forbidOnly: isOnGitHub,
  retries: isOnGitHub ? 1 : 0,
  reporter: isOnGitHub ? [['list'], ['github']] : 'list',
  use: {
    baseURL: ADDRESS,
    locale: 'en-US',
    timezoneId: 'America/Chicago',
    trace: 'retain-on-failure',
    contextOptions: { reducedMotion: 'reduce' },
  },
  projects: [
    { name: 'computer', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    // Playwright uses WebKit for this one, which is what Safari is made of.
    { name: 'phone', use: devices['iPhone 15'] },
  ],
  webServer: {
    // As it goes online, with the settings for this computer.
    command:
      'pnpm db:local && pnpm exec vite build --mode development && pnpm exec vite preview --mode development',
    url: ADDRESS,
    reuseExistingServer: !isOnGitHub,
    timeout: 120_000,
  },
});
