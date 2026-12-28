import { loadConfig } from '../config.js';
import { createDb } from '../db/client.js';
import { createOllamaProvider } from '../llm/ollama.js';
import { createPgBossQueue } from '../queue/pgBossQueue.js';
import { dailyPick } from './rank/dailyPick.js';
import { rescoreProfile } from './rank/rescore.js';
import { jsonLog } from './run/log.js';
import { runFetch } from './run/runFetch.js';
import { createPoliteHttp } from './sources/http.js';

const config = loadConfig();
const { db, pool } = createDb(config.databaseUrl);
const queue = await createPgBossQueue(config.databaseUrl, config.scheduleTimeZone);
const llm = createOllamaProvider(config.ollama);
const deps = { db, http: createPoliteHttp(), log: jsonLog, llm, timeZone: config.scheduleTimeZone };

await queue.work('fetch', (payload) => runFetch(deps, queue, payload));
await queue.work('rescore', async ({ searchProfileId }) => {
  const result = await rescoreProfile(db, searchProfileId);
  jsonLog(result ? 'rescore.finished' : 'rescore.profileMissing', { searchProfileId, ...result });
});
await queue.work('dailyPick', async () => jsonLog('dailyPick.finished', { ...(await dailyPick(db, { llm, log: jsonLog })) }));
jsonLog('worker.started', { queues: ['fetch', 'rescore', 'dailyPick'], timeZone: config.scheduleTimeZone });

async function shutdown(signal: string) {
  jsonLog('worker.stopping', { signal });
  await queue.stop();
  await pool.end();
  process.exit(0);
}
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));
