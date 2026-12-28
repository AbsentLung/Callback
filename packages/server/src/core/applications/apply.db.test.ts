import { applicationListItemSchema } from '@callback/shared';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  applications, companies, jobLocations, jobs, locations, matches, searchProfiles, sources, users,
} from '../../db/schema/index.js';
import { buildApp } from '../app.js';
import { createTestApp, noLlm, recordingQueue, resetDb, type TestApp } from '../testApp.js';
import { companyRow } from '../../db/companies.js';

let t: TestApp;
let profileId: number;
let acmeId: number;
beforeAll(async () => {
  t = await createTestApp();
});
beforeEach(async () => {
  await resetDb(t.db);
  t.queue.sent.length = 0;
  t.queue.cancelled.length = 0;
  await t.db.update(users).set({ resumeKey: 'resumes/1/cv.pdf', resumeName: 'Joey CV.pdf' }).where(eq(users.id, t.userId));
  const [p] = await t.db.insert(searchProfiles).values({ userId: t.userId, name: 'SWE', salaryFloor: 1 }).returning();
  profileId = p!.id;
  const [acme] = await t.db.insert(companies).values(companyRow('Acme')).returning();
  acmeId = acme!.id;
});
afterAll(() => t.close());

let n = 0;
async function addMatch(companyId = acmeId, fields: Partial<typeof jobs.$inferInsert> = {}, profile = profileId) {
  const [source] = await t.db.select().from(sources).limit(1);
  const [job] = await t.db.insert(jobs).values({
    companyId, sourceId: source!.id, externalId: `e${++n}`, url: `https://example.com/${n}`,
    title: 'Engineer', titleKey: 'engineer', workSetup: 'hybrid', salaryMin: 150000, summary: 'Build things',
    raw: {}, ...fields,
  }).returning();
  const [m] = await t.db.insert(matches).values({ searchProfileId: profile, jobId: job!.id, score: 1 }).returning();
  return { matchId: m!.id, jobId: job!.id };
}

const apply = (matchId: number, body: object = {}) =>
  t.app.inject({ method: 'POST', url: `/api/v1/matches/${matchId}/apply`, payload: body });
const cancel = (id: number) => t.app.inject({ method: 'POST', url: `/api/v1/applications/${id}/cancel` });
const attempt = async (id: number) => (await t.db.select().from(applications).where(eq(applications.id, id)))[0]!;

async function submittedAt(daysAgo: number) {
  const { matchId } = await addMatch();
  const when = new Date(Date.now() - daysAgo * 86_400_000);
  await t.db.insert(applications).values({
    matchId, mode: 'A', resumeKey: 'r', title: 'Old', companyName: 'Acme', url: 'https://x',
    workSetup: 'remote', appliedAt: when, endedAt: when,
  });
}

describe('POST /matches/:id/apply', () => {
  it('snapshots the job and resume, uses the default mode, and queues the apply', async () => {
    const { matchId, jobId } = await addMatch();
    const [brooklyn] = await t.db.select().from(locations).where(eq(locations.name, 'Brooklyn'));
    await t.db.insert(jobLocations).values({ jobId, locationId: brooklyn!.id });

    const res = await apply(matchId);
    expect(res.statusCode).toBe(201);
    const { id } = res.json();
    expect(applicationListItemSchema.parse(res.json())).toEqual({
      id, title: 'Engineer', companyName: 'Acme', mode: 'A', status: 'running', handoff: null, error: null, appliedAt: null,
      location: 'Brooklyn', salaryMin: 150000, salaryMax: null, unansweredDrafts: 0,
    });
    expect(await attempt(id)).toMatchObject({
      mode: 'A', title: 'Engineer', companyName: 'Acme', workSetup: 'hybrid', salaryMin: 150000,
      summary: 'Build things', location: 'Brooklyn', resumeKey: 'resumes/1/cv.pdf',
      resumeName: 'Joey CV.pdf', endedAt: null, appliedAt: null,
    });
    expect(t.queue.sent).toEqual([{ name: 'apply', data: { applicationId: id } }]);
  });

  it('takes an explicit mode', async () => {
    const { id } = (await apply((await addMatch()).matchId, { mode: 'B' })).json();
    expect((await attempt(id)).mode).toBe('B');
  });

  it('needs a resume, an open job and your own match', async () => {
    const { matchId } = await addMatch(acmeId, { closedAt: new Date() });
    expect((await apply(matchId)).json()).toEqual({ error: 'This job has been taken down' });

    await t.db.update(users).set({ resumeKey: null }).where(eq(users.id, t.userId));
    expect((await apply((await addMatch()).matchId)).statusCode).toBe(409);

    const [other] = await t.db.insert(users).values({ email: 'o@example.com', fullName: 'O' }).returning();
    const [theirs] = await t.db.insert(searchProfiles).values({ userId: other!.id, name: 'x', salaryFloor: 1 }).returning();
    expect((await apply((await addMatch(acmeId, {}, theirs!.id)).matchId)).statusCode).toBe(404);
  });

  it('refuses a second attempt at a company while one is running', async () => {
    expect((await apply((await addMatch()).matchId)).statusCode).toBe(201);
    const second = await apply((await addMatch()).matchId);
    expect(second.json()).toEqual({ error: 'An application to Acme is already in progress' });

    const [other] = await t.db.insert(companies).values(companyRow('Other Co')).returning();
    const third = await apply((await addMatch(other!.id)).matchId);
    expect(third.json()).toMatchObject({ id: expect.any(Number) });
  });

  it('ignores other users’ attempts at the same company', async () => {
    const [other] = await t.db.insert(users).values({ email: 'o@example.com', fullName: 'O' }).returning();
    const [theirs] = await t.db.insert(searchProfiles).values({ userId: other!.id, name: 'x', salaryFloor: 1 }).returning();
    const { matchId } = await addMatch(acmeId, {}, theirs!.id);
    await t.db.insert(applications).values({
      matchId, mode: 'A', resumeKey: 'r', title: 'x', companyName: 'Acme', url: 'https://x', workSetup: 'remote',
    });
    expect((await apply((await addMatch()).matchId)).statusCode).toBe(201);
  });

  it('counts only submitted attempts inside the window toward the company cap', async () => {
    await submittedAt(10);
    await submittedAt(20);
    await submittedAt(120);
    const failed = await addMatch();
    await t.db.insert(applications).values({
      matchId: failed.matchId, mode: 'A', resumeKey: 'r', title: 'x', companyName: 'Acme',
      url: 'https://x', workSetup: 'remote', endedAt: new Date(), error: 'Form changed',
    });

    const third = await apply((await addMatch()).matchId);
    expect(third.statusCode).toBe(201);
    await cancel(third.json().id);

    await submittedAt(5);
    const fourth = await apply((await addMatch()).matchId);
    expect(fourth.statusCode).toBe(409);
    expect(fourth.json().error).toMatch(/applied to Acme 3 times in the last 90 days/);

    await t.db.update(users).set({ companyCapMax: 4 }).where(eq(users.id, t.userId));
    expect((await apply((await addMatch()).matchId)).statusCode).toBe(201);
  });

  it('ends the attempt if it can’t be queued, so the company isn’t blocked', async () => {
    const broken = { ...recordingQueue(), send: async () => { throw new Error('pg-boss down'); } };
    const app = buildApp({ db: t.db, storage: t.storage, llm: noLlm, queue: broken, userId: t.userId });
    const res = await app.inject({ method: 'POST', url: `/api/v1/matches/${(await addMatch()).matchId}/apply` });
    expect(res.statusCode).toBe(500);
    await app.close();
    const [row] = await t.db.select().from(applications);
    expect(row).toMatchObject({ error: 'Could not queue the application' });
    expect(row!.endedAt).not.toBeNull();
    expect((await apply((await addMatch()).matchId)).statusCode).toBe(201);
  });
});

describe('POST /applications/:id/cancel', () => {
  it('ends a running attempt, cancels its queued job, and refuses a second cancel', async () => {
    const { id } = (await apply((await addMatch()).matchId)).json();
    expect((await cancel(id)).statusCode).toBe(204);
    const row = await attempt(id);
    expect(row.cancelledAt).not.toBeNull();
    expect(row.endedAt).toEqual(row.cancelledAt);
    expect(t.queue.cancelled).toEqual([{ name: 'apply', data: { applicationId: id } }]);
    expect((await cancel(id)).statusCode).toBe(409);
  });

  it('404s for another user’s or a missing application', async () => {
    const { id } = (await apply((await addMatch()).matchId)).json();
    const [other] = await t.db.insert(users).values({ email: 'o@example.com', fullName: 'O' }).returning();
    const app = buildApp({ db: t.db, storage: t.storage, llm: noLlm, queue: t.queue, userId: other!.id });
    expect((await app.inject({ method: 'POST', url: `/api/v1/applications/${id}/cancel` })).statusCode).toBe(404);
    await app.close();
    expect((await cancel(999999)).statusCode).toBe(404);
  });
});
