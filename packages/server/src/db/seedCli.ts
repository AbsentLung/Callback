import { loadConfig } from '../config.js';
import { createDb } from './client.js';
import { seed } from './seed/seed.js';

const { db, pool } = createDb(loadConfig().databaseUrl);
await seed(db);
await pool.end();
console.log('seed applied');
