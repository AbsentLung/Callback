import { loadConfig } from '../config.js';
import { createDb } from './client.js';
import { runMigrations } from './migrate.js';

const { db, pool } = createDb(loadConfig().databaseUrl);
await runMigrations(db);
await pool.end();
console.log('migrations applied');
