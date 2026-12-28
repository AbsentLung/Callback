import type { FastifyInstance } from 'fastify';

// Expo web in dev (`expo start --web`); the native app sends no Origin.
export const allowedOrigins: ReadonlySet<string> = new Set(['http://localhost:8081', 'http://127.0.0.1:8081']);

const readMethods = new Set(['GET', 'HEAD', 'OPTIONS']);

export function registerCors(app: FastifyInstance): void {
  app.addHook('onRequest', async (req, reply) => {
    const origin = req.headers.origin;
    if (origin === undefined) return;
    const allowed = allowedOrigins.has(origin);
    if (allowed) {
      reply.header('access-control-allow-origin', origin).header('vary', 'Origin');
    }
    if (req.method === 'OPTIONS' && req.headers['access-control-request-method']) {
      if (!allowed) return reply.code(403).send({ error: 'Origin not allowed' });
      return reply.code(204)
        .header('access-control-allow-methods', 'GET, POST, PUT, PATCH, DELETE')
        .header('access-control-allow-headers', req.headers['access-control-request-headers'] ?? 'content-type')
        .header('access-control-max-age', '600')
        .send();
    }
    // A page on any other site could otherwise make the browser send writes to localhost.
    if (!allowed && !readMethods.has(req.method)) return reply.code(403).send({ error: 'Origin not allowed' });
  });
}
