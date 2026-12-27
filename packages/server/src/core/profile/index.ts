import type { FastifyInstance } from 'fastify';
import type { Db } from '../../db/client.js';
import { historyRoutes } from './historyRoutes.js';
import { meRoutes } from './meRoutes.js';
import { skillRoutes } from './skillRoutes.js';

export async function profileModule(api: FastifyInstance, opts: { db: Db }): Promise<void> {
  await api.register(meRoutes, opts);
  await api.register(skillRoutes, opts);
  await api.register(historyRoutes, opts);
}
