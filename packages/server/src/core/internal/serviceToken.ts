import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { HttpError } from '../errors.js';

const digest = (s: string) => createHash('sha256').update(s).digest();

// Hashing first makes both sides 32 bytes, so the comparison doesn't leak the token's length.
export function tokenMatches(presented: string, expected: string): boolean {
  return timingSafeEqual(digest(presented), digest(expected));
}

export function requireServiceToken(api: FastifyInstance, token: string): void {
  api.addHook('onRequest', async (req) => {
    const header = req.headers.authorization ?? '';
    const presented = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : '';
    if (!presented || !tokenMatches(presented, token)) throw new HttpError(401, 'Unauthorized');
  });
}
