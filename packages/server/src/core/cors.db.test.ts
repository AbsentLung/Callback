import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './testApp.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(() => t.close());

const expo = 'http://localhost:8081';
const evil = 'https://evil.example';
let n = 0;
const post = (origin?: string) => t.app.inject({
  method: 'POST', url: '/api/v1/answers', payload: { question: `Q${++n}?`, answer: 'A' },
  headers: origin ? { origin } : {},
});

describe('CORS', () => {
  it('lets the Expo web origin read and write, with CORS headers', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/api/v1/health', headers: { origin: expo } });
    expect(res.headers['access-control-allow-origin']).toBe(expo);
    expect((await post(expo)).statusCode).toBe(201);
  });

  it('answers the Expo preflight and refuses anyone else’s', async () => {
    const preflight = (origin: string) => t.app.inject({
      method: 'OPTIONS', url: '/api/v1/answers',
      headers: { origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' },
    });
    const ok = await preflight(expo);
    expect(ok.statusCode).toBe(204);
    expect(ok.headers['access-control-allow-methods']).toContain('PATCH');
    expect(ok.headers['access-control-allow-headers']).toBe('content-type');
    expect((await preflight(evil)).statusCode).toBe(403);
  });

  it('rejects writes from other origins but allows requests with no Origin', async () => {
    expect((await post(evil)).statusCode).toBe(403);
    expect((await t.app.inject({ method: 'DELETE', url: '/api/v1/answers/1', headers: { origin: 'null' } })).statusCode).toBe(403);
    const read = await t.app.inject({ method: 'GET', url: '/api/v1/health', headers: { origin: evil } });
    expect(read.statusCode).toBe(200);
    expect(read.headers['access-control-allow-origin']).toBeUndefined();
    expect((await post()).statusCode).toBe(201);
  });
});
