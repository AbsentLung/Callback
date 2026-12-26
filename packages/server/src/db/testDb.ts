// Tests use their own database so they never touch dev data.
export const testDatabaseUrl =
  process.env.TEST_DATABASE_URL ?? 'postgres://callback:callback@127.0.0.1:5433/callback_test';

// globalSetup drops this database, so only ever touch one named *_test.
export function assertTestDbName(name: string): void {
  if (!name.endsWith('_test')) {
    throw new Error(`Refusing to drop "${name}": test DB names must end in _test`);
  }
}
