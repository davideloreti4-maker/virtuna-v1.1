import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  timeout: 120000,
  expect: { timeout: 10000 },
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  reporter: [
    ['html', { outputFolder: 'playwright-report' }],
    ['list'],
  ],
  outputDir: 'test-results',

  use: {
    // Port 3000 stays the default, but slot/milestone worktrees each run their own dev
    // server on their own port (one server per port is a house rule) — a hardcoded 3000
    // meant this suite silently targeted whatever OTHER worktree happened to own it.
    baseURL: process.env.E2E_BASE_URL || 'http://localhost:3000',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
    colorScheme: 'dark',
  },

  projects: [
    {
      name: 'setup',
      testMatch: /auth\.setup\.ts/,
    },
    {
      name: 'chromium',
      testIgnore: [/landing-attila\.spec\.ts/, /funnel-v3\.spec\.ts/, /funnel-v3-first-run\.spec\.ts/],
      use: {
        viewport: { width: 1440, height: 900 },
        storageState: './e2e/auth/state.json',
      },
      dependencies: ['setup'],
    },
    {
      // The Attila landing at / (new look): signed out, so no stored session and no setup step.
      name: 'landing',
      testMatch: /landing-attila\.spec\.ts/,
    },
    {
      // Funnel v3's /start (goal → account → locked → the checkout sheet): signed out, no stored session.
      name: 'funnel-v3',
      testMatch: /funnel-v3\.spec\.ts/,
    },
    {
      // Funnel v3's first run on Home (part 2): signed in as a made-up anonymous buyer through the spec's own stand-in
      // Supabase (e2e/supabase-stub.ts), so no stored session and no setup step. Open it at localhost (CSRF origin).
      name: 'funnel-v3-first-run',
      testMatch: /funnel-v3-first-run\.spec\.ts/,
    },
  ],
});
