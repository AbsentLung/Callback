import pg from 'pg';
import { createDb } from './client.js';
import { runMigrations } from './migrate.js';
import { assertTestDbName, testDatabaseUrl } from './testDb.js';

export async function setup(): Promise<void> {
  const url = new URL(testDatabaseUrl);
  const dbName = url.pathname.slice(1);
  assertTestDbName(dbName);
  const adminUrl = new URL(testDatabaseUrl);
  adminUrl.pathname = '/postgres';
  const admin = new pg.Client({ connectionString: adminUrl.toString() });
  try {
    await admin.connect();
  } catch (err) {
    throw new Error(`Test Postgres unreachable at ${url.host}. Run \`docker compose up -d db\`.`, {
      cause: err,
    });
  }
  await admin.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
  await admin.query(`CREATE DATABASE "${dbName}"`);
  await admin.end();

  const { db, pool } = createDb(testDatabaseUrl);
  await runMigrations(db);
  await pool.end();
}
