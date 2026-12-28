import { chromium } from 'playwright';
import type { ApplyMode } from '@callback/shared';
import { loadConfig } from '../config.js';
import { createPoliteHttp } from '../fetch/sources/http.js';
import { createPgBossQueue } from '../queue/pgBossQueue.js';
import { createLocalDiskStorage } from '../storage/localDisk.js';
import { HttpCoreClient } from './httpCoreClient.js';
import { handleApplyJob } from './worker.js';

const config = loadConfig();
if (!config.core.serviceToken) {
  console.error('apply service: CORE_SERVICE_TOKEN is not set (see .env.example); refusing to start');
  process.exit(1);
}

const queue = await createPgBossQueue(config.databaseUrl, config.scheduleTimeZone);
const deps = {
  core: new HttpCoreClient(config.core.url, config.core.serviceToken),
  storage: createLocalDiskStorage(config.storageDir),
  // One persistent profile keeps sign-ins (Q36); it can only be open once, so jobs run one at a time.
  launch: (mode: ApplyMode) => chromium.launchPersistentContext(config.apply.profileDir, { headless: mode !== 'B' }),
  dryRun: config.apply.dryRun,
  humanWaitMs: config.apply.humanWaitMs,
  http: createPoliteHttp(),
};

await queue.work('apply', async ({ applicationId }, { signal }) => {
  const outcome = await handleApplyJob(deps, applicationId, signal);
  console.log(`apply ${applicationId}: ${outcome.outcome}`);
});
console.log(`apply service: waiting for jobs (dry run ${config.apply.dryRun ? 'on' : 'OFF'})`);

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => void queue.stop().then(() => process.exit(0)));
}
