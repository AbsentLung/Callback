import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  applicationAnswers, applicationDrafts, applications, companies, jobs, matches, searchProfiles, sources, userAnswers,
  users,
} from '../../db/schema/index.js';
import { buildApp } from '../app.js';
import { createTestApp, noLlm, resetDb, type TestApp, testServiceToken } from '../testApp.js';
import { companyRow } from '../../db/companies.js';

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
  const [c] = await t.db.insert(companies).values(companyRow('Acme')).returning();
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

async function startAttempt(mode: 'A' | 'B' = 'B'): Promise<number> {
  return (await inject('POST', `/matches/${matchId}/apply`, { mode })).json().id;
}
// Mode A after its first pass: what Apply's awaitingApproval result leaves behind.
const awaitReview = (id: number) =>
  t.db.update(applications).set({ step: 'waitingForYou' }).where(eq(applications.id, id));
async function reviewReady(): Promise<number> {
  const id = await startAttempt('A');
  await awaitReview(id);
  return id;
}
const end = (id: number, fields: Partial<typeof applications.$inferInsert> = { handoff: 'newQuestions' }) =>
  t.db.update(applications).set({ endedAt: new Date(), ...fields }).where(eq(applications.id, id));

describe('PATCH /applications/:id/drafts/:draftId', () => {
  it('updates the answer or the bank flag, storing blank as null', async () => {
    const id = await startAttempt();
    const [d] = await t.db.insert(applicationDrafts).values({ applicationId: id, question: 'Why?', answer: 'x', source: 'llm' }).returning();
    const url = `/applications/${id}/drafts/${d!.id}`;
    expect((await inject('PATCH', url, { answer: '  Because  ' })).json()).toEqual({
      id: d!.id, question: 'Why?', answer: 'Because', source: 'llm', confidence: null, saveToBank: false, required: false,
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
      { applicationId: oldId, question: 'Q2', answer: null, required: true },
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
    await end(item.id);
    const approve = await inject('POST', `/applications/${item.id}/approve`, {
      answers: [{ question: 'Q2', answer: '', saveToBank: false }],
    });
    expect(approve.statusCode).toBe(400);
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

describe('POST /applications/:id/approve', () => {
  const approve = (id: number, answers: { question: string; answer: string; saveToBank: boolean }[]) =>
    inject('POST', `/applications/${id}/approve`, { answers });
  const bankRows = () => t.db.select().from(userAnswers).where(eq(userAnswers.userId, t.userId));

  it('records the answers, saves the flagged ones to the bank, and re-sends apply', async () => {
    const id = await reviewReady();
    t.queue.sent.length = 0;
    const res = await approve(id, [
      { question: 'Why us?', answer: ' I use your API daily. ', saveToBank: true },
      { question: 'Team?', answer: 'Platform', saveToBank: false },
      { question: 'Optional note', answer: '', saveToBank: true },
    ]);
    expect(res.statusCode).toBe(202);
    const sent = await t.db.select().from(applicationAnswers).where(eq(applicationAnswers.applicationId, id));
    expect(sent.map((a) => [a.question, a.answer])).toEqual([['Why us?', 'I use your API daily.'], ['Team?', 'Platform'], ['Optional note', '']]);
    expect((await bankRows()).map((a) => [a.question, a.answer, a.approved])).toEqual([['Why us?', 'I use your API daily.', true]]);
    expect(t.queue.sent).toEqual([{ name: 'apply', data: { applicationId: id } }]);
    const internal = await t.app.inject({
      method: 'GET', url: `/api/v1/internal/applications/${id}/answers`,
      headers: { authorization: `Bearer ${testServiceToken}` },
    });
    expect(internal.json().answers).toHaveLength(3);
  });

  it('writes a row for every draft, blank ones as \'\', so Apply never sees them as new', async () => {
    const id = await reviewReady();
    await t.db.insert(applicationDrafts).values([
      { applicationId: id, question: 'Why us?', answer: 'Drafted', source: 'llm' },
      { applicationId: id, question: 'Pronouns (optional)' },
      { applicationId: id, question: 'Team?', answer: 'Platform', source: 'answerBank' },
    ]);
    expect((await approve(id, [{ question: 'why us', answer: 'Mine', saveToBank: false }])).statusCode).toBe(202);
    const sent = await t.db.select().from(applicationAnswers).where(eq(applicationAnswers.applicationId, id));
    expect(sent.map((a) => [a.question, a.answer])).toEqual([['Why us?', 'Mine'], ['Pronouns (optional)', ''], ['Team?', 'Platform']]);
  });

  it('400s when a required answer is blank, saving and sending nothing', async () => {
    const id = await reviewReady();
    t.queue.sent.length = 0;
    await t.db.insert(applicationDrafts).values([
      { applicationId: id, question: 'Last name', required: true },
      { applicationId: id, question: 'Pronouns', required: false },
    ]);
    const res = await approve(id, [{ question: 'Last name', answer: '  ', saveToBank: true }]);
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toContain('Last name');
    expect(await t.db.select().from(applicationAnswers).where(eq(applicationAnswers.applicationId, id))).toEqual([]);
    expect(t.queue.sent).toEqual([]);
    expect((await approve(id, [{ question: 'Last name', answer: 'Rivera', saveToBank: false }])).statusCode).toBe(202);
  });

  it('updates an existing saved answer for the same question (any case) instead of a 409', async () => {
    await t.db.insert(userAnswers).values({ userId: t.userId, question: 'Why Us?', answer: 'Old', approved: true });
    const id = await reviewReady();
    expect((await approve(id, [{ question: 'why us?', answer: 'New', saveToBank: true }])).statusCode).toBe(202);
    expect((await bankRows()).map((a) => [a.question, a.answer])).toEqual([['Why Us?', 'New']]);
  });

  it('replaces answers approved earlier for the same attempt', async () => {
    const id = await reviewReady();
    await approve(id, [{ question: 'Q1', answer: 'first', saveToBank: false }]);
    await awaitReview(id);
    await approve(id, [{ question: 'Q1', answer: 'second', saveToBank: false }, { question: 'Q2', answer: 'x', saveToBank: false }]);
    const sent = await t.db.select().from(applicationAnswers).where(eq(applicationAnswers.applicationId, id));
    expect(sent.map((a) => a.answer)).toEqual(['second', 'x']);
  });

  it('on an ended, unsubmitted attempt, starts a new mode A attempt carrying the answers', async () => {
    const oldId = await startAttempt();
    await t.db.insert(applicationDrafts).values({ applicationId: oldId, question: 'Why us?', answer: null, required: true });
    await end(oldId);
    t.queue.sent.length = 0;
    const res = await approve(oldId, [{ question: 'Why us?', answer: 'Mine', saveToBank: true }]);
    expect(res.statusCode).toBe(202);
    const item = res.json();
    expect(item.id).not.toBe(oldId);
    expect(item).toMatchObject({ mode: 'A', handoff: null, appliedAt: null });
    const sent = await t.db.select().from(applicationAnswers).where(eq(applicationAnswers.applicationId, item.id));
    expect(sent.map((a) => [a.question, a.answer])).toEqual([['Why us?', 'Mine']]);
    expect((await row(oldId)).dismissedAt).not.toBeNull();
    expect((await bankRows()).map((a) => a.answer)).toEqual(['Mine']);
    expect(t.queue.sent).toEqual([{ name: 'apply', data: { applicationId: item.id } }]);
  });

  it('on a running attempt, needs mode A waiting for review; a second click is a 409', async () => {
    const id = await reviewReady();
    t.queue.sent.length = 0;
    const res = await approve(id, []);
    expect(res.statusCode).toBe(202);
    expect(res.json()).toMatchObject({ id });
    expect((await row(id)).step).toBeNull();
    expect((await approve(id, [])).statusCode).toBe(409);
    expect(t.queue.sent).toHaveLength(1);
    await end(id);

    const firstPass = await startAttempt('A');
    await t.db.update(applications).set({ step: 'drafting' }).where(eq(applications.id, firstPass));
    expect((await approve(firstPass, [])).statusCode).toBe(409);
    await end(firstPass);
    const modeB = await startAttempt('B');
    await awaitReview(modeB);
    expect((await approve(modeB, [])).statusCode).toBe(409);
  });

  it('races retry on the same ended attempt without deadlocking: one wins, the other 409s', async () => {
    for (let i = 0; i < 5; i++) {
      const oldId = await startAttempt();
      await end(oldId);
      const [a, r] = await Promise.all([
        approve(oldId, []), inject('POST', `/applications/${oldId}/retry`),
      ]);
      expect([a.statusCode, r.statusCode].sort()).toEqual([202, 409]);
      const winner = a.statusCode === 202 ? a : r;
      await end(winner.json().id);
    }
  });

  it('409s once submitted, saving nothing', async () => {
    const id = await startAttempt();
    await end(id, { appliedAt: new Date() });
    t.queue.sent.length = 0;
    expect((await approve(id, [{ question: 'Q', answer: 'A', saveToBank: true }])).statusCode).toBe(409);
    expect(await bankRows()).toEqual([]);
    expect(t.queue.sent).toEqual([]);
  });
});
