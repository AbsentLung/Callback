import Fastify, { type FastifyInstance } from 'fastify';
import { registerAuthStub } from './authStub.js';

export function buildApp(opts: { userId: number }): FastifyInstance {
  const app = Fastify({ logger: process.env.NODE_ENV !== 'test' });
  registerAuthStub(app, opts.userId);
  app.register(
    async (api) => {
      api.get('/health', async () => ({ ok: true }));
    },
    { prefix: '/api/v1' },
  );
  return app;
}
