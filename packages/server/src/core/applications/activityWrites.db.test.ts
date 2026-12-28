import { asc, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { companyRow } from '../../db/companies.js';
import {
  applications, companies, jobs, matches, searchProfiles, sources, userActivity, users,
} from '../../db/schema/index.js';
import { buildApp } from '../app.js';
import { createTestApp, noLlm, recordingQueue, resetDb, type TestApp, testServiceToken } from '../testApp.js';

let t: TestApp;
let appId: number;

beforeAll(async () => {
  t = await createTestApp();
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
  }).returning();
  appId = a!.id;
});
afterAll(() => t.close());

const internal = (path: string, payload: object) => t.app.inject({
  method: 'POST', url: `/api/v1/internal/applications/${appId}${path}`, payload,
  headers: { authorization: `Bearer ${testServiceToken}` },
});
const activity = () => t.db.select().from(userActivity).orderBy(asc(userActivity.id));
const reopen = () => t.db.update(applications)
  .set({ endedAt: null, cancelledAt: null, dismissedAt: null, handoff: null, error: null, appliedAt: null })
  .where(eq(applications.id, appId));

describe('Activity written by Core', () => {
  it('records each step Apply reports, and review as waitingForYou', async () => {
    await internal('/progress', { step: 'reading', message: 'Reading the form', at: '2026-12-28T10:00:00.000Z' });
    await internal('/result', { outcome: 'awaitingApproval' });
    expect((await activity()).map((a) => [a.userId, a.kind, a.step, a.message, a.applicationId])).toEqual([
      [t.userId, 'applyStep', 'reading', 'Reading the form', appId],
      [t.userId, 'applyStep', 'waitingForYou', 'Ready for review', appId],
    ]);
  });

  it('records why an attempt ended: each result, cancel and dismiss', async () => {
    const results = [
      { outcome: 'submitted', appliedAt: '2026-12-28T10:00:00.000Z' },
      { outcome: 'failed', error: 'Timed out on the second page' },
      { outcome: 'handoff', handoff: 'login' },
      { outcome: 'dryRun' },
    ];
    for (const result of results) {
      await reopen();
      expect((await internal('/result', result)).statusCode).toBe(204);
    }
    await reopen();
    await t.app.inject({ method: 'POST', url: `/api/v1/applications/${appId}/cancel` });
    await reopen();
    await t.app.inject({ method: 'POST', url: `/api/v1/applications/${appId}/dismiss` });
    expect((await activity()).map((a) => [a.kind, a.handoff, a.message])).toEqual([
      ['applyEnded', null, 'Submitted the application'],
      ['applyEnded', null, 'Failed: Timed out on the second page'],
      ['applyEnded', 'login', 'Stopped: the site asks you to sign in or prove you are human'],
      ['applyEnded', null, 'Dry run: stopped before the final Submit'],
      ['applyEnded', null, 'Cancelled'],
      ['applyEnded', null, 'Dismissed while it was running, so it was cancelled'],
    ]);
  });

  it('records an attempt that may have been submitted as unclear, however it ended', async () => {
    await internal('/result', { outcome: 'unclear', reason: 'No confirmation page' });
    await reopen();
    await t.db.update(applications).set({ step: 'submitting' }).where(eq(applications.id, appId));
    await t.app.inject({ method: 'POST', url: `/api/v1/applications/${appId}/cancel` });
    expect((await activity()).map((a) => [a.handoff, a.message])).toEqual([
      ['unclear', 'Not sure it went through: No confirmation page'],
      ['unclear', 'Not sure it went through: Cancelled after Submit may have been clicked, so it may have gone through'],
    ]);
  });

  it('records an attempt that could not be queued', async () => {
    const broken = { ...recordingQueue(), send: async () => { throw new Error('pg-boss down'); } };
    const app = buildApp({ db: t.db, storage: t.storage, llm: noLlm, queue: broken, userId: t.userId });
    await t.db.update(applications).set({ step: 'waitingForYou' }).where(eq(applications.id, appId));
    const res = await app.inject({ method: 'POST', url: `/api/v1/applications/${appId}/approve`, payload: { answers: [] } });
    await app.close();
    expect(res.statusCode).toBe(500);
    expect((await activity()).map((a) => a.message)).toEqual(['Could not queue the application']);
  });

  it('never fails the work when the activity write fails', async () => {
    await t.db.execute(sql`ALTER TABLE user_activity RENAME TO user_activity_away`);
    try {
      const step = await internal('/progress', { step: 'opening', message: 'Opening', at: '2026-12-28T10:00:00.000Z' });
      expect(step.statusCode).toBe(204);
      const result = await internal('/result', { outcome: 'handoff', handoff: 'newQuestions' });
      expect(result.statusCode).toBe(204);
    } finally {
      await t.db.execute(sql`ALTER TABLE user_activity_away RENAME TO user_activity`);
    }
    const [row] = await t.db.select().from(applications).where(eq(applications.id, appId));
    expect(row).toMatchObject({ handoff: 'newQuestions', step: 'opening' });
    expect(await activity()).toEqual([]);
  });
});
