import { env } from 'node:process'
import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './tests/e2e',
  testIgnore: '**/*.vitals.spec.ts',
  fullyParallel: true,
  // Browser journeys and isolated production builds share CPU and memory.
  workers: 4,
  // Longer journeys take 20-30s on a 4-vCPU CI runner while isolated
  // production builds run beside them; 30s left no headroom.
  timeout: 60_000,
  // Pages that show local data wait for the database worker, which loads its
  // modules from the shared dev server and compiles SQLite first. Under the
  // suite's load that took longer than the default 5s; budgets for real
  // loading times live in the vitals suite.
  expect: { timeout: 10_000 },
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:3000',
    // Existing journeys use German; detection scenarios override this explicitly.
    locale: 'de-DE',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: 'pnpm dev --host 127.0.0.1 --strictPort',
    url: 'http://127.0.0.1:3000',
    reuseExistingServer: !env.CI,
    timeout: 120_000,
  },
})
