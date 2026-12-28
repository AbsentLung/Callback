import { applicationListItemSchema } from '@callback/shared';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { companyRow } from '../../db/companies.js';
import { applications, companies, jobs, matches, searchProfiles, sources, users } from '../../db/schema/index.js';
import { createTestApp, resetDb, type TestApp } from '../testApp.js';
import { unclearBecause } from './unclear.js';

let t: TestApp;
let profileId: number;
let acmeId: number;
beforeAll(async () => {
  t = await createTestApp();
});
beforeEach(async () => {
  await resetDb(t.db);
  await t.db.update(users).set({ resumeKey: 'resumes/1/cv.pdf' }).where(eq(users.id, t.userId));
  const [p] = await t.db.insert(searchProfiles).values({ userId: t.userId, name: 'SWE', salaryFloor: 1 }).returning();
  profileId = p!.id;
  const [acme] = await t.db.insert(companies).values(companyRow('Acme')).returning();
  acmeId = acme!.id;
});
afterAll(() => t.close());

let n = 0;
async function addJob() {
  const [source] = await t.db.select().from(sources).limit(1);
  const [job] = await t.db.insert(jobs).values({
    companyId: acmeId, sourceId: source!.id, externalId: `u${++n}`, url: `https://example.com/${n}`,
    title: 'Engineer', titleKey: 'engineer', raw: {},
  }).returning();
  return job!.id;
}
async function addMatch(jobId?: number, profile = profileId) {
  const [m] = await t.db.insert(matches).values({ searchProfileId: profile, jobId: jobId ?? await addJob(), score: 1 }).returning();
  return m!.id;
}
async function addAttempt(fields: Partial<typeof applications.$inferInsert> = {}, matchId?: number) {
  const [a] = await t.db.insert(applications).values({
    matchId: matchId ?? await addMatch(), mode: 'A', resumeKey: 'r', title: 'Engineer', companyName: 'Acme',
    url: 'https://x', workSetup: 'remote', ...fields,
  }).returning();
  return a!.id;
}
const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000);
const unclear = (fields: Partial<typeof applications.$inferInsert> = {}, matchId?: number) =>
  addAttempt({ handoff: 'unclear', error: 'No confirmation page', endedAt: daysAgo(1), ...fields }, matchId);

const post = (url: string, payload?: object) => t.app.inject({ method: 'POST', url: `/api/v1${url}`, payload });
const attempt = async (id: number) => (await t.db.select().from(applications).where(eq(applications.id, id)))[0]!;

describe('cancel when Submit may have been clicked', () => {
  it('saves the attempt as unclear at submitting, or mode B at waitingForYou', async () => {
    const cases = [
      { mode: 'A', step: 'submitting', unclear: true },
      { mode: 'B', step: 'waitingForYou', unclear: true },
      { mode: 'A', step: 'waitingForYou', unclear: false },
      { mode: 'C', step: 'reading', unclear: false },
    ] as const;
    for (const c of cases) {
      const id = await addAttempt({ mode: c.mode, step: c.step });
      expect((await post(`/applications/${id}/cancel`)).statusCode).toBe(204);
      expect(await attempt(id)).toMatchObject(c.unclear
        ? { handoff: 'unclear', error: unclearBecause.cancelled, appliedAt: null }
        : { handoff: null, error: null });
      expect((await attempt(id)).endedAt).not.toBeNull();
    }
  });

  it('keeps an attempt that dismiss made unclear in Needs you, with a 409', async () => {
    const id = await addAttempt({ step: 'submitting' });
    expect((await post(`/applications/${id}/dismiss`)).statusCode).toBe(409);
    expect(await attempt(id)).toMatchObject({ handoff: 'unclear', dismissedAt: null });
  });
});

describe('while an attempt is unclear', () => {
  it('refuses retry, approve and dismiss', async () => {
    const id = await unclear();
    for (const [path, body] of [['retry', undefined], ['approve', { answers: [] }], ['dismiss', undefined]] as const) {
      const res = await post(`/applications/${id}/${path}`, body);
      expect(res.statusCode, path).toBe(409);
      expect(res.json().error).toMatch(/may have been submitted/);
    }
    expect(await t.db.select().from(applications)).toHaveLength(1);
  });

  it('counts toward the company cap from endedAt', async () => {
    await t.db.update(users).set({ companyCapMax: 1, companyCapDays: 90 }).where(eq(users.id, t.userId));
    const old = await unclear({ endedAt: daysAgo(100) });
    expect((await post(`/matches/${await addMatch()}/apply`)).statusCode).toBe(201);
    await t.db.delete(applications).where(eq(applications.id, old));
    await t.db.update(applications).set({ endedAt: new Date() });
    await unclear();
    const res = await post(`/matches/${await addMatch()}/apply`);
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toMatch(/limit is 1/);
  });

  it('refuses a new attempt at the same job from any search profile', async () => {
    const jobId = await addJob();
    const [other] = await t.db.insert(searchProfiles).values({ userId: t.userId, name: 'Other', salaryFloor: 1 }).returning();
    const otherMatch = await addMatch(jobId, other!.id);
    const id = await unclear({}, await addMatch(jobId));
    expect((await post(`/matches/${otherMatch}/apply`)).json().error).toMatch(/may have been submitted/);
    await t.db.update(applications).set({ handoff: null, appliedAt: daysAgo(1) }).where(eq(applications.id, id));
    expect((await post(`/matches/${otherMatch}/apply`)).json().error).toBe('You already applied to this job');
    await t.db.update(applications).set({ appliedAt: null, error: 'Timed out' }).where(eq(applications.id, id));
    expect((await post(`/matches/${otherMatch}/apply`)).statusCode).toBe(201);
  });
});

describe('list item status', () => {
  it('is worked out from endedAt, mode and step', async () => {
    const cases = [
      [{ mode: 'A', step: 'waitingForYou' }, 'waitingForReview'],
      [{ mode: 'B', step: 'waitingForYou' }, 'running'],
      [{ mode: 'C', step: 'reading' }, 'running'],
      [{ mode: 'A', step: 'waitingForYou', endedAt: daysAgo(1), error: 'Timed out' }, 'stopped'],
    ] as const;
    for (const [fields, status] of cases) {
      const id = await addAttempt(fields);
      const res = await t.app.inject({ method: 'GET', url: `/api/v1/applications/${id}` });
      expect(res.json(), JSON.stringify(fields)).toMatchObject({ status, error: 'error' in fields ? fields.error : null });
    }
  });
});

describe('POST /applications/:id/resolve', () => {
  it('submitted: applied as of endedAt, handoff cleared, match applied', async () => {
    const endedAt = daysAgo(2);
    const matchId = await addMatch();
    const id = await unclear({ endedAt }, matchId);
    const res = await post(`/applications/${id}/resolve`, { submitted: true });
    expect(res.statusCode).toBe(200);
    expect(applicationListItemSchema.parse(res.json())).toMatchObject({ id, handoff: null, appliedAt: endedAt.toISOString() });
    const [m] = await t.db.select().from(matches).where(eq(matches.id, matchId));
    expect(m!.state).toBe('applied');
  });

  it('not submitted: handoff cleared, so retry works again', async () => {
    const id = await unclear();
    const before = await attempt(id);
    const res = await post(`/applications/${id}/resolve`, { submitted: false });
    expect(res.json()).toMatchObject({
      id, status: 'stopped', handoff: null, appliedAt: null, error: "You said this didn't go through",
    });
    expect((await attempt(id)).endedAt).toEqual(before.endedAt);
    expect((await post(`/applications/${id}/retry`)).statusCode).toBe(202);
  });

  it('409s unless the attempt is unclear, and validates the body', async () => {
    const id = await addAttempt({ endedAt: daysAgo(1), error: 'Timed out' });
    expect((await post(`/applications/${id}/resolve`, { submitted: true })).statusCode).toBe(409);
    expect((await post(`/applications/${await unclear()}/resolve`, {})).statusCode).toBe(400);
    expect((await post('/applications/9999/resolve', { submitted: true })).statusCode).toBe(404);
  });
});
