import { defineConfig, devices } from '@playwright/test';
import { existsSync } from 'node:fs';

/**
 * Load .env.local (git-ignored) so tests can read E2E_TEST_EMAIL and
 * E2E_TEST_PASSWORD. Values are never written to committed files.
 */
if (existsSync('.env.local')) {
  process.loadEnvFile('.env.local');
}

const BASE_URL = 'http://localhost:3000';

/**
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig({
  testDir: './tests',
  /* All tests share one test account, and the list test expects it to be
     empty, so tests run one at a time. */
  fullyParallel: false,
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* Retry on CI only */
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  /* List results in the terminal; keep the HTML report without auto-opening it. */
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: BASE_URL,
    /* Collect trace when retrying the failed test. See https://playwright.dev/docs/trace-viewer */
    trace: 'on-first-retry',
    /* Every test gets the server's fixed AI answers (lib/ai-test-substitute.ts),
       so no test makes a live, paid OpenRouter call. This matters beyond the
       chat: saving a recipe also requests an embedding. The cookie name must
       match TEST_SUBSTITUTE_COOKIE; the server honours it only on `npm run dev`. */
    /* The second cookie stops the welcome dialog ("How it works") from
       opening by itself and covering the page; only tests/onboarding.spec.ts
       removes it. Its name must match SKIP_ONBOARDING_COOKIE in lib/onboarding.ts. */
    storageState: {
      cookies: [
        {
          name: 'e2e-skip-onboarding',
          value: '1',
          domain: 'localhost',
          path: '/',
          expires: -1,
          httpOnly: false,
          secure: false,
          sameSite: 'Lax',
        },
        {
          name: 'e2e-fake-ai',
          value: '1',
          domain: 'localhost',
          path: '/',
          expires: -1,
          httpOnly: false,
          secure: false,
          sameSite: 'Lax',
        },
      ],
      origins: [],
    },
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  /* Start the dev server if it isn't already running on localhost:3000. */
  webServer: {
    command: 'npm run dev',
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
