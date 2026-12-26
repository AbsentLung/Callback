import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { Db } from '../db/client.js';
import { buildApp } from './app.js';
import { HttpError, notFound } from './errors.js';

// These routes never reach the database.
const noDb = {} as Db;

describe('Core app', () => {
  const app = buildApp({ db: noDb, userId: 42 });
  app.get('/whoami', async (request) => ({ userId: request.userId }));
  app.get('/missing', async () => {
    throw notFound('Thing');
  });
  app.get('/conflict', async () => {
    throw new HttpError(409, 'Already running');
  });
  app.get('/boom', async () => {
    throw new Error('SELECT secret FROM users');
  });
  app.post('/validate', async (request) => z.object({ n: z.number() }).parse(request.body));

  beforeAll(() => app.ready());
  afterAll(() => app.close());

  it('answers the health check', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
  });

  it('sets the seeded user id on every request', async () => {
    const res = await app.inject({ method: 'GET', url: '/whoami' });
    expect(res.json()).toEqual({ userId: 42 });
  });

  it('turns a Zod error into a 400 with the issues', async () => {
    const res = await app.inject({ method: 'POST', url: '/validate', payload: { n: 'x' } });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: 'Invalid request', issues: [{ path: ['n'] }] });
  });

  it('sends HttpError status and message', async () => {
    expect((await app.inject({ method: 'GET', url: '/missing' })).json()).toEqual({
      error: 'Thing not found',
    });
    expect((await app.inject({ method: 'GET', url: '/conflict' })).statusCode).toBe(409);
  });

  it('hides the message of unexpected errors', async () => {
    const res = await app.inject({ method: 'GET', url: '/boom' });
    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({ error: 'Internal error' });
  });

  it('keeps Fastify 4xx errors such as a bad JSON body', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/validate',
      headers: { 'content-type': 'application/json' },
      payload: '{bad',
    });
    expect(res.statusCode).toBe(400);
  });
});
