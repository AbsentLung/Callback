import { loadConfig } from '../config.js';
import { createDb } from '../db/client.js';
import { createOllamaProvider } from '../llm/ollama.js';
import { createPgBossQueue } from '../queue/pgBossQueue.js';
import { createLocalDiskStorage } from '../storage/localDisk.js';
import { sweepEveryMs } from './applications/stalledSweep.js';
import { buildApp } from './app.js';
import { findSeededUserId } from './authStub.js';

const config = loadConfig();
const { db } = createDb(config.databaseUrl);
const storage = createLocalDiskStorage(config.storageDir);
const llm = createOllamaProvider(config.ollama);
const queue = await createPgBossQueue(config.databaseUrl, config.scheduleTimeZone);
const app = buildApp({
  db, storage, llm, queue, userId: await findSeededUserId(db), serviceToken: config.core.serviceToken, sweepEveryMs,
});
// v1 has no auth, so Core must never be reachable beyond localhost (see CORE_HOST).
await app.listen({ host: config.coreHost, port: config.corePort });
