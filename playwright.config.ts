import { defineConfig } from '@playwright/test';
import { localEnv } from './tests/helpers/db';

const port = 3100;

// e2e runs against the real local Supabase stack (`npm run db:start`). The config is loaded by
// the runner and by every worker; workers inherit the values cached in process.env here.
if (!process.env.E2E_SUPABASE_URL) {
  const env = localEnv();
  process.env.E2E_SUPABASE_URL = env.url;
  process.env.E2E_SUPABASE_ANON_KEY = env.anonKey;
  process.env.E2E_SUPABASE_SERVICE_KEY = env.serviceKey;
}

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  // Bundled chromium by default (CI: `npx playwright install --with-deps chromium`). Set PW_CHANNEL=chrome to use system Chrome.
  use: { baseURL: `http://localhost:${port}`, channel: process.env.PW_CHANNEL || undefined },
  webServer: {
    command: `npm run build && npm run start -- -p ${port}`,
    url: `http://localhost:${port}/en`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
    env: {
      NEXT_PUBLIC_SUPABASE_URL: process.env.E2E_SUPABASE_URL!,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.E2E_SUPABASE_ANON_KEY!,
      SUPABASE_SERVICE_ROLE_KEY: process.env.E2E_SUPABASE_SERVICE_KEY!,
      NEXT_PUBLIC_SITE_URL: `http://localhost:${port}`,
      VISITOR_HASH_SECRET: 'e2e-visitor-hash-secret',
    },
  },
});
