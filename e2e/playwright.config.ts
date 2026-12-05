import { defineConfig, devices } from '@playwright/test';

const APP_URL = process.env.E2E_APP_URL ?? 'http://localhost:5173';

// One browser, one worker: the journeys share one stack. Each journey signs
// up its own user (e2e_settings.py raises the per-caller code limit for it)
// and no test is retried.
export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  // The dev server compiles each screen on its first visit, so the first
  // journeys are slow; the later ones run against a warm server.
  timeout: 90_000,
  expect: { timeout: 30_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: APP_URL,
    locale: 'uk-UA',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    ...devices['Pixel 7'],
  },
});
