import { existsSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

// Lets each worktree set its own TEST_DATABASE_URL in .env, so test runs don't wipe each other.
if (existsSync('.env')) process.loadEnvFile('.env');

export default defineConfig({
  test: {
    include: ['packages/*/src/**/*.test.ts'],
    globalSetup: ['packages/server/src/db/testDb.globalSetup.ts'],
    env: { NODE_ENV: 'test' },
    // DB test files share one database, so run files one at a time.
    fileParallelism: false,
  },
});
