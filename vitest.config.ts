import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/src/**/*.test.ts'],
    globalSetup: ['packages/server/src/db/testDb.globalSetup.ts'],
    env: { NODE_ENV: 'test' },
    // DB test files share one database, so run files one at a time.
    fileParallelism: false,
  },
});
