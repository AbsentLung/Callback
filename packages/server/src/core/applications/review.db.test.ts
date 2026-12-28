import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  applicationDrafts, applications, companies, jobs, matches, searchProfiles, sources, users,
} from '../../db/schema/index.js';
import { buildApp } from '../app.js';
import { createTestApp, noLlm, resetDb, type TestApp } from '../testApp.js';

let t: TestApp;
let matchId: number;
beforeAll(async () => {
  t = await createTestApp();
});
beforeEach(async () => {
  await resetDb(t.db);
  t.queue.sent.length = 0;
  t.queue.cancelled.length = 0;
  await t.db.update(users).set({ resumeKey: 'resumes/1/cv.pdf', resumeName: 'CV.pdf' }).where(eq(users.id, t.userId));
  const [p] = await t.db.insert(searchProfiles).values({ userId: t.userId, name: 'SWE', salaryFloor: 1 }).returning();
  const [c] = await t.db.insert(companies).values({ name: 'Acme' }).returning();
  const [s] = await t.db.select().from(sources).limit(1);
  const [j] = await t.db.insert(jobs).values({
    companyId: c!.id, sourceId: s!.id, externalId: 'e', url: 'https://x', title: 'Engineer', titleKey: 'engineer',
    workSetup: 'remote', raw: {},
  }).returning();
  matchId = (await t.db.insert(matches).values({ searchProfileId: p!.id, jobId: j!.id, score: 1 }).returning())[0]!.id;
});
afterAll(() => t.close());

const inject = (method: 'POST' | 'PATCH', url: string, payload?: object) =>
  t.app.inject({ method, url: `/api/v1${url}`, ...(payload ? { payload } : {}) });
const row = async (id: number) => (await t.db.select().from(applications).where(eq(applications.id, id)))[0]!;
const draftsOf = (id: number) => t.db.select().from(applicationDrafts).where(eq(applicationDrafts.applicationId, id));

async function startAttempt(): Promise<number> {
  return (await inject('POST', `/matches/${matchId}/apply`, { mode: 'B' })).json().id;
}
const end = (id: number, fields: Partial<typeof applications.$inferInsert> = { handoff: 'newQuestions' }) =>
  t.db.update(applications).set({ endedAt: new Date(), ...fields }).where(eq(applications.id, id));

describe('PATCH /applications/:id/drafts/:draftId', () => {
  it('updates the answer or the bank flag, storing blank as null', async () => {
    const id = await startAttempt();
    const [d] = await t.db.insert(applicationDrafts).values({ applicationId: id, question: 'Why?', answer: 'x', source: 'llm' }).returning();
    const url = `/applications/${id}/drafts/${d!.id}`;
    expect((await inject('PATCH', url, { answer: '  Because  ' })).json()).toEqual({
      id: d!.id, question: 'Why?', answer: 'Because', source: 'llm', confidence: null, saveToBank: false,
    });
    expect((await inject('PATCH', url, { saveToBank: true })).json()).toMatchObject({ answer: 'Because', saveToBank: true });
    expect((await inject('PATCH', url, { answer: '   ' })).json().answer).toBeNull();
    expect((await inject('PATCH', url, {})).statusCode).toBe(400);
  });

  it('404s a draft of another application, 409s once submitted', async () => {
    const id = await startAttempt();
    const [d] = await t.db.insert(applicationDrafts).values({ applicationId: id, question: 'Q' }).returning();
    expect((await inject('PATCH', `/applications/${id + 1000}/drafts/${d!.id}`, { answer: 'a' })).statusCode).toBe(404);
    await end(id, { appliedAt: new Date() });
    expect((await inject('PATCH', `/applications/${id}/drafts/${d!.id}`, { answer: 'a' })).statusCode).toBe(409);
  });
});

describe('POST /applications/:id/retry', () => {
  it('starts a new attempt with the old snapshot and drafts, and retires the old one', async () => {
    const oldId = await startAttempt();
    await t.db.insert(applicationDrafts).values([
      { applicationId: oldId, question: 'Q1', answer: 'A1', source: 'llm', confidence: 'medium', saveToBank: true },
      { applicationId: oldId, question: 'Q2', answer: null },
    ]);
    await end(oldId);
    t.queue.sent.length = 0;

    const res = await inject('POST', `/applications/${oldId}/retry`);
    expect(res.statusCode).toBe(202);
    const item = res.json();
    expect(item.id).not.toBe(oldId);
    expect(item).toMatchObject({ mode: 'B', handoff: null, appliedAt: null, unansweredDrafts: 1, companyName: 'Acme' });
    expect(await row(item.id)).toMatchObject({ endedAt: null, resumeName: 'CV.pdf', matchId });
    expect((await draftsOf(item.id)).map(({ id: _i, applicationId: _a, ...d }) => d)).toEqual(
      (await draftsOf(oldId)).map(({ id: _i, applicationId: _a, ...d }) => d),
    );
    expect((await row(oldId)).dismissedAt).not.toBeNull();
    expect(t.queue.sent).toEqual([{ name: 'apply', data: { applicationId: item.id } }]);
  });

  it('409s while running, once submitted, or at the company cap; 404 for others', async () => {
    const id = await startAttempt();
    expect((await inject('POST', `/applications/${id}/retry`)).statusCode).toBe(409);
    await end(id);
    await t.db.update(users).set({ companyCapMax: 0 }).where(eq(users.id, t.userId));
    expect((await inject('POST', `/applications/${id}/retry`)).json().error).toMatch(/limit is 0/);
    await end(id, { appliedAt: new Date() });
    expect((await inject('POST', `/applications/${id}/retry`)).statusCode).toBe(409);

    const [o] = await t.db.insert(users).values({ email: 'o@example.com', fullName: 'O' }).returning();
    const app = buildApp({ db: t.db, storage: t.storage, llm: noLlm, queue: t.queue, userId: o!.id });
    expect((await app.inject({ method: 'POST', url: `/api/v1/applications/${id}/retry` })).statusCode).toBe(404);
    await app.close();
  });
});

describe('POST /applications/:id/dismiss', () => {
  it('cancels a running attempt, then hides it from Needs you', async () => {
    const id = await startAttempt();
    expect((await inject('POST', `/applications/${id}/dismiss`)).statusCode).toBe(204);
    const r = await row(id);
    expect(r.dismissedAt).not.toBeNull();
    expect(r.cancelledAt).not.toBeNull();
    expect(t.queue.cancelled).toEqual([{ name: 'apply', data: { applicationId: id } }]);
    const list = (await t.app.inject({ method: 'GET', url: '/api/v1/applications?tab=needsYou' })).json();
    expect(list.items).toEqual([]);
  });

  it('dismisses an ended attempt without cancelling; 409 once submitted', async () => {
    const id = await startAttempt();
    await end(id);
    expect((await inject('POST', `/applications/${id}/dismiss`)).statusCode).toBe(204);
    expect(t.queue.cancelled).toEqual([]);
    expect((await row(id)).cancelledAt).toBeNull();
    await end(id, { appliedAt: new Date() });
    expect((await inject('POST', `/applications/${id}/dismiss`)).statusCode).toBe(409);
  });
});
