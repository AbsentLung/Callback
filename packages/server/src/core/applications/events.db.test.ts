import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { companyRow } from '../../db/companies.js';
import { applications, companies, jobs, matches, searchProfiles, sources, users } from '../../db/schema/index.js';
import { buildApp } from '../app.js';
import { createTestApp, noLlm, recordingQueue, resetDb, type TestApp, testServiceToken } from '../testApp.js';

let t: TestApp;
let base: string;
let appId: number;
const expo = 'http://localhost:8081';
const extraApps: FastifyInstance[] = [];

beforeAll(async () => {
  t = await createTestApp();
  base = await t.app.listen({ host: '127.0.0.1', port: 0 });
});
beforeEach(async () => {
  await resetDb(t.db);
  await t.db.update(users).set({ resumeKey: 'resumes/1/cv.pdf' }).where(eq(users.id, t.userId));
  const [p] = await t.db.insert(searchProfiles).values({ userId: t.userId, name: 'SWE', salaryFloor: 1 }).returning();
  const [c] = await t.db.insert(companies).values(companyRow('Acme')).returning();
  const [s] = await t.db.select().from(sources).limit(1);
  const [j] = await t.db.insert(jobs).values({
    companyId: c!.id, sourceId: s!.id, externalId: 'e', url: 'https://x', title: 'Engineer', titleKey: 'engineer', raw: {},
  }).returning();
  const [m] = await t.db.insert(matches).values({ searchProfileId: p!.id, jobId: j!.id, score: 1 }).returning();
  const [a] = await t.db.insert(applications).values({
    matchId: m!.id, mode: 'A', resumeKey: 'r', title: 'Engineer', companyName: 'Acme', url: 'https://x', workSetup: 'remote',
    step: 'waitingForYou', stepMessage: 'Ready for review', stepAt: new Date('2026-12-27T15:00:00.000Z'),
  }).returning();
  appId = a!.id;
});
afterEach(async () => {
  for (const app of extraApps.splice(0)) await app.close();
});
afterAll(() => t.close());

// Reads the stream frame by frame; `next` waits for the next whole event.
async function connect(url = base) {
  const res = await fetch(`${url}/api/v1/applications/${appId}/events`, { headers: { origin: expo } });
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  async function next(): Promise<{ event: string; data: unknown } | 'closed'> {
    for (;;) {
      const end = buffer.indexOf('\n\n');
      if (end >= 0) {
        const frame = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (frame.startsWith(':')) continue;
        const event = /^event: (.+)$/m.exec(frame)![1]!;
        return { event, data: JSON.parse(/^data: (.+)$/m.exec(frame)![1]!) };
      }
      const { value, done } = await reader.read();
      if (done) return 'closed';
      buffer += value;
    }
  }
  return { res, next, cancel: () => reader.cancel() };
}

const internal = (path: string, payload: object) => t.app.inject({
  method: 'POST', url: `/api/v1/internal/applications/${appId}${path}`, payload,
  headers: { authorization: `Bearer ${testServiceToken}` },
});

describe('GET /applications/:id/events', () => {
  it('sends the current step on connect, then live steps, then ended, and closes', async () => {
    const s = await connect();
    expect(s.res.status).toBe(200);
    expect(s.res.headers.get('content-type')).toMatch(/^text\/event-stream/);
    expect(s.res.headers.get('access-control-allow-origin')).toBe(expo);
    expect(await s.next()).toEqual({
      event: 'progress', data: { step: 'waitingForYou', message: 'Ready for review', at: '2026-12-27T15:00:00.000Z' },
    });
    const at = '2026-12-27T15:01:00.000Z';
    await internal('/progress', { step: 'submitting', message: 'Submitting', at });
    expect(await s.next()).toEqual({ event: 'progress', data: { step: 'submitting', message: 'Submitting', at } });
    await internal('/result', { outcome: 'submitted', appliedAt: at });
    expect(await s.next()).toMatchObject({ event: 'ended' });
    expect(await s.next()).toBe('closed');
  });

  it('sends ended straight away when the attempt has already ended', async () => {
    const endedAt = new Date('2026-12-27T16:00:00.000Z');
    await t.db.update(applications).set({ endedAt, handoff: 'login' }).where(eq(applications.id, appId));
    const s = await connect();
    expect(await s.next()).toEqual({ event: 'ended', data: { at: endedAt.toISOString() } });
    expect(await s.next()).toBe('closed');
  });

  it('sends ended on cancel and on dismiss', async () => {
    for (const action of ['cancel', 'dismiss']) {
      await t.db.update(applications).set({ endedAt: null, cancelledAt: null, dismissedAt: null }).where(eq(applications.id, appId));
      const s = await connect();
      await s.next();
      expect((await t.app.inject({ method: 'POST', url: `/api/v1/applications/${appId}/${action}` })).statusCode).toBe(204);
      expect(await s.next()).toMatchObject({ event: 'ended' });
      expect(await s.next()).toBe('closed');
    }
  });

  it('sends ended when the apply job can’t be queued', async () => {
    const broken = { ...recordingQueue(), send: async () => { throw new Error('pg-boss down'); } };
    const app = buildApp({ db: t.db, storage: t.storage, llm: noLlm, queue: broken, userId: t.userId });
    extraApps.push(app);
    const s = await connect(await app.listen({ host: '127.0.0.1', port: 0 }));
    await s.next();
    const res = await app.inject({ method: 'POST', url: `/api/v1/applications/${appId}/approve`, payload: { answers: [] } });
    expect(res.statusCode).toBe(500);
    expect(await s.next()).toMatchObject({ event: 'ended' });
  });

  it('sends nothing until Apply reports a step, and 404s an attempt that isn’t yours', async () => {
    await t.db.update(applications).set({ step: null, stepMessage: null, stepAt: null }).where(eq(applications.id, appId));
    const s = await connect();
    await internal('/progress', { step: 'opening', message: 'Opening', at: '2026-12-27T15:00:00.000Z' });
    expect(await s.next()).toMatchObject({ event: 'progress', data: { step: 'opening' } });
    await s.cancel();
    const res = await t.app.inject({ method: 'GET', url: '/api/v1/applications/999999/events' });
    expect(res.statusCode).toBe(404);
  });
});
