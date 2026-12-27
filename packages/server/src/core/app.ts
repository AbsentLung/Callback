import multipart from '@fastify/multipart';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Db } from '../db/client.js';
import type { BlobStorage } from '../storage/blobStorage.js';
import { registerAuthStub } from './authStub.js';
import { maxDocumentBytes } from './documentUpload.js';
import { registerErrorHandler } from './errors.js';
import { profileModule } from './profile/index.js';

export type CoreDeps = { db: Db; storage: BlobStorage; userId: number };

export function buildApp(deps: CoreDeps): FastifyInstance {
  const app = Fastify({ logger: process.env.NODE_ENV !== 'test' });
  registerAuthStub(app, deps.userId);
  registerErrorHandler(app);
  app.register(multipart, { limits: { fileSize: maxDocumentBytes, files: 1 } });
  app.register(
    async (api) => {
      api.get('/health', async () => ({ ok: true }));
      await api.register(profileModule, { db: deps.db, storage: deps.storage });
    },
    { prefix: '/api/v1' },
  );
  return app;
}
