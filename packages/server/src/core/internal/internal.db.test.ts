import { eq, ne } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  applicationAnswers, applications, companies, companyBoards, jobs, matches, searchProfiles, sources, users,
} from '../../db/schema/index.js';
import { buildApp } from '../app.js';
import { createTestApp, noLlm, resetDb, type TestApp, testServiceToken } from '../testApp.js';
import { tokenMatches } from './serviceToken.js';
import { companyRow } from '../../db/companies.js';

let t: TestApp;
let appId: number;
let matchId: number;
let companyId: number;
let source: typeof sources.$inferSelect;
beforeAll(async () => {
  t = await createTestApp();
});
beforeEach(async () => {
  await resetDb(t.db);
  await t.db.update(users).set({ autopilot: 'confident' }).where(eq(users.id, t.userId));
  const [p] = await t.db.insert(searchProfiles).values({ userId: t.userId, name: 'SWE', salaryFloor: 1 }).returning();
  const [c] = await t.db.insert(companies).values(companyRow('Acme')).returning();
  const [s] = await t.db.select().from(sources).limit(1);
  source = s!;
  companyId = c!.id;
  const [j] = await t.db.insert(jobs).values({
    companyId: c!.id, sourceId: s!.id, externalId: 'e1', url: 'https://example.com/j',
    title: 'Engineer', titleKey: 'engineer', raw: {},
  }).returning();
  const [m] = await t.db.insert(matches).values({ searchProfileId: p!.id, jobId: j!.id, score: 1 }).returning();
  matchId = m!.id;
  const [a] = await t.db.insert(applications).values({
    matchId, mode: 'A', resumeKey: 'resumes/1/x.pdf', resumeName: 'Joey CV.pdf', title: 'Engineer',
    companyName: 'Acme', url: 'https://example.com/j', workSetup: 'remote',
  }).returning();
  appId = a!.id;
});
afterAll(() => t.close());

const bearer = { authorization: `Bearer ${testServiceToken}` };
const internal = (method: 'GET' | 'POST', path: string, payload?: object, headers: Record<string, string> = bearer) =>
  t.app.inject({ method, url: `/api/v1/internal/applications/${appId}${path}`, payload, headers });
const attempt = async () => (await t.db.select().from(applications).where(eq(applications.id, appId)))[0]!;

describe('service token', () => {
  it('compares tokens of any length safely', () => {
    expect(tokenMatches('abc', 'abc')).toBe(true);
    expect(tokenMatches('abc', 'abcd')).toBe(false);
  });

  it('401s without the right bearer token', async () => {
    const tries: Record<string, string>[] = [{}, { authorization: 'Bearer wrong' }, { authorization: testServiceToken }];
    for (const headers of tries) {
      const res = await internal('GET', '', undefined, headers);
      expect(res.statusCode).toBe(401);
      expect(res.json()).toEqual({ error: 'Unauthorized' });
    }
    expect((await internal('GET', '')).statusCode).toBe(200);
  });

  it('serves no internal routes when no token is configured', async () => {
    const app = buildApp({ db: t.db, storage: t.storage, llm: noLlm, queue: t.queue, userId: t.userId });
    const res = await app.inject({ method: 'GET', url: `/api/v1/internal/applications/${appId}`, headers: bearer });
    expect(res.statusCode).toBe(404);
    await app.close();
  });
});

describe('GET /internal/applications/:id', () => {
  it('returns what Apply needs to start, with the user’s autopilot setting', async () => {
    expect((await internal('GET', '')).json()).toEqual({
      mode: 'A', url: 'https://example.com/j', resumeKey: 'resumes/1/x.pdf',
      resumeName: 'Joey CV.pdf', autopilot: 'confident', source: source.name, externalId: 'e1', boardToken: null,
      coverLetterKey: null, coverLetterName: null,
    });
    const res = await t.app.inject({ method: 'GET', url: '/api/v1/internal/applications/999999', headers: bearer });
    expect(res.statusCode).toBe(404);
  });

  it('gives the board token only when the company has exactly one board on the job’s source', async () => {
    const token = async () => (await internal('GET', '')).json().boardToken;
    const [other] = await t.db.select().from(sources).where(ne(sources.id, source.id)).limit(1);
    await t.db.insert(companyBoards).values({ companyId, sourceId: other!.id, boardToken: 'acme-elsewhere' });
    expect(await token()).toBeNull();
    await t.db.insert(companyBoards).values({ companyId, sourceId: source.id, boardToken: 'acme' });
    expect(await token()).toBe('acme');
    await t.db.insert(companyBoards).values({ companyId, sourceId: source.id, boardToken: 'acme-eu' });
    expect(await token()).toBeNull();
  });

  it('returns approved answers in order, and appliedAt', async () => {
    expect((await internal('GET', '/answers')).json()).toEqual({ appliedAt: null, answers: [] });
    await t.db.insert(applicationAnswers).values([
      { applicationId: appId, question: 'Q1', answer: 'A1' },
      { applicationId: appId, question: 'Q2', answer: 'A2' },
    ]);
    expect((await internal('GET', '/answers')).json().answers).toEqual([
      { question: 'Q1', answer: 'A1' }, { question: 'Q2', answer: 'A2' },
    ]);
  });
});

describe('POST /internal/applications/:id/result', () => {
  it('records a submission and marks the match applied', async () => {
    const at = '2026-12-27T15:00:00.000Z';
    expect((await internal('POST', '/result', { outcome: 'submitted', appliedAt: at })).statusCode).toBe(204);
    const row = await attempt();
    expect(row.appliedAt?.toISOString()).toBe(at);
    expect(row.endedAt).not.toBeNull();
    const [m] = await t.db.select().from(matches).where(eq(matches.id, matchId));
    expect(m!.state).toBe('applied');
    expect((await internal('GET', '/answers')).json().appliedAt).toBe(at);
  });

  it('records a failure or a handoff as ended, without touching the match', async () => {
    await internal('POST', '/result', { outcome: 'failed', error: 'Form changed' });
    expect(await attempt()).toMatchObject({ error: 'Form changed', appliedAt: null, handoff: null });
    expect((await attempt()).endedAt).not.toBeNull();

    await t.db.update(applications).set({ endedAt: null, error: null }).where(eq(applications.id, appId));
    await internal('POST', '/result', { outcome: 'handoff', handoff: 'login' });
    expect(await attempt()).toMatchObject({ handoff: 'login' });
    const [m] = await t.db.select().from(matches).where(eq(matches.id, matchId));
    expect(m!.state).toBe('new');
  });

  it('ends a dry run without submitting, so the company is no longer blocked', async () => {
    expect((await internal('POST', '/result', { outcome: 'dryRun' })).statusCode).toBe(204);
    const a = await attempt();
    expect(a.endedAt).not.toBeNull();
    expect(a).toMatchObject({ appliedAt: null, handoff: null, error: null });
    const [m] = await t.db.select().from(matches).where(eq(matches.id, matchId));
    expect(m!.state).toBe('new');
  });

  it('stores an unclear result as the unclear handoff, with its reason, not as submitted', async () => {
    const reason = "The page didn't change after Submit";
    expect((await internal('POST', '/result', { outcome: 'unclear', reason })).statusCode).toBe(204);
    expect(await attempt()).toMatchObject({ handoff: 'unclear', error: reason, appliedAt: null });
    expect((await attempt()).endedAt).not.toBeNull();
  });

  it('keeps an attempt running while it waits for review', async () => {
    expect((await internal('POST', '/result', { outcome: 'awaitingApproval' })).statusCode).toBe(204);
    expect(await attempt()).toMatchObject({ endedAt: null, step: 'waitingForYou' });
  });

  it('refuses a result for an attempt that already ended, and bad bodies', async () => {
    const now = new Date();
    await t.db.update(applications).set({ cancelledAt: now, endedAt: now }).where(eq(applications.id, appId));
    expect((await internal('POST', '/result', { outcome: 'failed', error: 'x' })).statusCode).toBe(409);
    expect((await internal('POST', '/result', { outcome: 'done' })).statusCode).toBe(400);
  });
});

describe('POST /internal/applications/:id/progress', () => {
  it('stores the latest step while running, 409 once ended, 404 for no attempt', async () => {
    const at = '2026-12-27T15:00:00.000Z';
    expect((await internal('POST', '/progress', { step: 'reading', message: 'Reading the form', at })).statusCode).toBe(204);
    expect(await attempt()).toMatchObject({ step: 'reading', stepMessage: 'Reading the form', stepAt: new Date(at) });
    expect((await internal('POST', '/progress', { step: 'nope', message: 'x', at })).statusCode).toBe(400);
    const res = await t.app.inject({
      method: 'POST', url: '/api/v1/internal/applications/999999/progress', headers: bearer,
      payload: { step: 'reading', message: 'x', at },
    });
    expect(res.statusCode).toBe(404);
    await t.db.update(applications).set({ endedAt: new Date(), error: 'x' }).where(eq(applications.id, appId));
    expect((await internal('POST', '/progress', { step: 'submitting', message: 'x', at })).statusCode).toBe(409);
  });
});
