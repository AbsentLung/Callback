import multipart from '@fastify/multipart';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Db } from '../db/client.js';
import type { LlmProvider } from '../llm/llm.js';
import type { JobQueue } from '../queue/jobQueue.js';
import type { BlobStorage } from '../storage/blobStorage.js';
import { activityRoutes } from './activity/activityRoutes.js';
import { answerRoutes } from './answers/answerRoutes.js';
import { applyRoutes } from './applications/applyRoutes.js';
import { AttemptEvents } from './applications/attemptEvents.js';
import { eventRoutes } from './applications/eventRoutes.js';
import { fileRoutes } from './applications/fileRoutes.js';
import { resolveRoutes } from './applications/resolveRoutes.js';
import { StalledSweep } from './applications/stalledSweep.js';
import { reviewRoutes } from './applications/reviewRoutes.js';
import { readRoutes as applicationReadRoutes } from './applications/readRoutes.js';
import { registerAuthStub } from './authStub.js';
import { maxDocumentBytes } from './documentUpload.js';
import { registerCors } from './cors.js';
import { watchRoutes } from './companies/watchRoutes.js';
import { registerErrorHandler } from './errors.js';
import { internalRoutes } from './internal/internalRoutes.js';
import { matchRoutes } from './jobs/matchRoutes.js';
import { picklistRoutes } from './jobs/picklistRoutes.js';
import { profileModule } from './profile/index.js';
import { searchProfileRoutes } from './searchProfiles/routes.js';

export type CoreDeps = {
  db: Db;
  storage: BlobStorage;
  llm: LlmProvider;
  queue: JobQueue;
  userId: number;
  // Unset means /internal/* isn't served at all.
  serviceToken?: string;
  // Set by main.ts; unset in tests, which call StalledSweep directly.
  sweepEveryMs?: number;
};

export function buildApp(deps: CoreDeps): FastifyInstance {
  const app = Fastify({ logger: process.env.NODE_ENV !== 'test' });
  const events = new AttemptEvents(deps.db, app.log);
  registerCors(app);
  registerAuthStub(app, deps.userId);
  registerErrorHandler(app);
  app.register(multipart, { limits: { fileSize: maxDocumentBytes, files: 1 } });
  app.register(
    async (api) => {
      api.get('/health', async () => ({ ok: true }));
      await api.register(picklistRoutes, { db: deps.db });
      await api.register(answerRoutes, { db: deps.db });
      await api.register(activityRoutes, { db: deps.db });
      await api.register(watchRoutes, { db: deps.db });
      await api.register(applicationReadRoutes, { db: deps.db });
      await api.register(matchRoutes, { db: deps.db });
      await api.register(profileModule, { db: deps.db, storage: deps.storage, llm: deps.llm });
      await api.register(searchProfileRoutes, { db: deps.db, queue: deps.queue, llm: deps.llm });
      if (deps.serviceToken) {
        await api.register(internalRoutes, {
          prefix: '/internal', db: deps.db, llm: deps.llm, serviceToken: deps.serviceToken, events,
        });
      }
      await api.register(applyRoutes, { db: deps.db, queue: deps.queue, events });
      await api.register(reviewRoutes, { db: deps.db, queue: deps.queue, events });
      await api.register(resolveRoutes, { db: deps.db });
      await api.register(eventRoutes, { db: deps.db, events });
      await api.register(fileRoutes, { db: deps.db, storage: deps.storage });
    },
    { prefix: '/api/v1' },
  );
  if (deps.sweepEveryMs) {
    const sweep = new StalledSweep(deps.db, deps.queue, events, app.log);
    let stop = () => {};
    app.addHook('onReady', async () => { stop = sweep.start(deps.sweepEveryMs!); });
    app.addHook('onClose', async () => stop());
  }
  return app;
}
