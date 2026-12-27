import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Load .env so TEST_DATABASE_URL (and the rest) apply without passing them by hand.
const envFile = fileURLToPath(new URL('.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

export default defineConfig({
  test: {
    include: ['packages/*/src/**/*.test.ts'],
    globalSetup: ['packages/server/src/db/testDb.globalSetup.ts'],
    env: { NODE_ENV: 'test' },
    // DB test files share one database, so run files one at a time.
    fileParallelism: false,
  },
});
