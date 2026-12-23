import { defineConfig, devices } from '@playwright/test'

// System tests: a real browser against the whole app, on the throwaway stack in
// docker-compose.e2e.yml. Its own ports, so `npm run dev` and `docker compose up` can keep running.
const url = 'http://localhost:5174'

export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.e2e.ts', // not *.test.ts or *.spec.ts, which Vitest would also run
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: true, // every test signs in as its own learner
  workers: 2,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: { ...devices['Desktop Chrome'], baseURL: url, actionTimeout: 10_000, trace: 'retain-on-failure' },
  webServer: {
    command: 'npm run dev -- --port 5174 --strictPort',
    url,
    reuseExistingServer: false,
    // These win over frontend/.env.local, which may name the real Firebase project.
    env: {
      API_PROXY_TARGET: 'http://localhost:8100',
      VITE_FIREBASE_PROJECT_ID: 'demo-snowlearning',
      VITE_FIREBASE_API_KEY: 'demo-api-key',
      VITE_FIREBASE_AUTH_DOMAIN: 'demo-snowlearning.firebaseapp.com',
      VITE_FIREBASE_APP_ID: 'demo-app',
      VITE_FIREBASE_AUTH_EMULATOR_URL: 'http://localhost:9199',
    },
  },
})
