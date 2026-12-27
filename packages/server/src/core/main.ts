import { loadConfig } from '../config.js';
import { createDb } from '../db/client.js';
import { buildApp } from './app.js';
import { findSeededUserId } from './authStub.js';

const config = loadConfig();
const { db } = createDb(config.databaseUrl);
const app = buildApp({ db, userId: await findSeededUserId(db) });
// v1 has no auth, so Core must never listen beyond localhost.
await app.listen({ host: '127.0.0.1', port: config.corePort });
