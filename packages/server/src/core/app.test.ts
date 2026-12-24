import { describe, expect, it } from 'vitest';
import { buildApp } from './app.js';

describe('Core app', () => {
  it('answers the health check', async () => {
    const app = buildApp({ userId: 1 });
    const res = await app.inject({ method: 'GET', url: '/api/v1/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
    await app.close();
  });

  it('sets the seeded user id on every request', async () => {
    const app = buildApp({ userId: 42 });
    app.get('/whoami', async (request) => ({ userId: request.userId }));
    const res = await app.inject({ method: 'GET', url: '/whoami' });
    expect(res.json()).toEqual({ userId: 42 });
    await app.close();
  });
});
