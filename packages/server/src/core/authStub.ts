import { asc } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../db/client.js';
import { users } from '../db/schema/index.js';

declare module 'fastify' {
  interface FastifyRequest {
    userId: number;
  }
}

// v1 has one seeded user and no sign-in; v3 replaces this with real auth.
export function registerAuthStub(app: FastifyInstance, userId: number): void {
  app.decorateRequest('userId', 0);
  app.addHook('onRequest', async (request) => {
    request.userId = userId;
  });
}

export async function findSeededUserId(db: Db): Promise<number> {
  const [user] = await db.select({ id: users.id }).from(users).orderBy(asc(users.id)).limit(1);
  if (!user) throw new Error('No user found. Run `npm run db:seed` first.');
  return user.id;
}
