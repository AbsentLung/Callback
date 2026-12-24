// Tests use their own database so they never touch dev data.
export const testDatabaseUrl =
  process.env.TEST_DATABASE_URL ?? 'postgres://callback:callback@127.0.0.1:5433/callback_test';
