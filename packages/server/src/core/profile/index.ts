import type { FastifyInstance } from 'fastify';
import type { Db } from '../../db/client.js';
import type { LlmProvider } from '../../llm/llm.js';
import type { BlobStorage } from '../../storage/blobStorage.js';
import { historyRoutes } from './historyRoutes.js';
import { linkedinRoutes } from './linkedinRoutes.js';
import { meRoutes } from './meRoutes.js';
import { resumeRoutes } from './resumeRoutes.js';
import { skillRoutes } from './skillRoutes.js';

export async function profileModule(
  api: FastifyInstance,
  opts: { db: Db; storage: BlobStorage; llm: LlmProvider },
): Promise<void> {
  await api.register(meRoutes, opts);
  await api.register(skillRoutes, opts);
  await api.register(historyRoutes, opts);
  await api.register(resumeRoutes, opts);
  await api.register(linkedinRoutes, opts);
}
