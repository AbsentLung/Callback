import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  applicationAnswers, applicationDrafts, applications, companies, jobs, matches, searchProfiles,
  sources, users,
} from '../../db/schema/index.js';
import { buildApp } from '../app.js';
import { createTestApp, noLlm, resetDb, type TestApp } from '../testApp.js';
import { companyRow } from '../../db/companies.js';

let t: TestApp;
let profileId: number;
let acmeId: number;
beforeAll(async () => {
  t = await createTestApp();
});
beforeEach(async () => {
  await resetDb(t.db);
  const [p] = await t.db.insert(searchProfiles).values({ userId: t.userId, name: 'SWE', salaryFloor: 1 }).returning();
  profileId = p!.id;
  acmeId = (await t.db.insert(companies).values(companyRow('Acme')).returning())[0]!.id;
});
afterAll(() => t.close());

let n = 0;
async function addAttempt(fields: Partial<typeof applications.$inferInsert> = {}, companyId = acmeId) {
  const [source] = await t.db.select().from(sources).limit(1);
  const [job] = await t.db.insert(jobs).values({
    companyId, sourceId: source!.id, externalId: `e${++n}`, url: `https://example.com/${n}`,
    title: 'Engineer', titleKey: 'engineer', raw: {},
  }).returning();
  const [m] = await t.db.insert(matches).values({ searchProfileId: profileId, jobId: job!.id, score: 1 }).returning();
  const [a] = await t.db.insert(applications).values({
    matchId: m!.id, mode: 'A', resumeKey: 'r', resumeName: 'CV.pdf', title: 'Engineer', companyName: 'Acme',
    url: 'https://example.com/j', workSetup: 'remote', ...fields,
  }).returning();
  return a!.id;
}

const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000);
const submitted = (d: number) => ({ appliedAt: daysAgo(d), endedAt: daysAgo(d) });
const list = async (query: string) => (await t.app.inject({ method: 'GET', url: `/api/v1/applications?${query}` })).json();
const ids = (page: { items: { id: number }[] }) => page.items.map((i) => i.id);

describe('GET /applications', () => {
  it('splits Needs you and Applied, newest first, with counts for both', async () => {
    const running = await addAttempt();
    await addAttempt({ dismissedAt: new Date() });
    const older = await addAttempt(submitted(5));
    const newer = await addAttempt(submitted(1));

    const needs = await list('tab=needsYou');
    expect(ids(needs)).toEqual([running]);
    expect(needs.counts).toEqual({ needsYou: 1, applied: 2 });
    expect(ids(await list(''))).toEqual([newer, older]);
  });

  it('searches title or company, case-insensitively and literally; counts ignore it', async () => {
    const a = await addAttempt({ ...submitted(1), title: 'Staff Engineer' });
    const b = await addAttempt({ ...submitted(2), companyName: 'Staffing Co' });
    await addAttempt({ ...submitted(3), title: '100% Remote' });
    const page = await list('q=staff');
    expect(ids(page)).toEqual([a, b]);
    expect(page.counts.applied).toBe(3);
    expect(ids(await list('q=%25%25'))).toEqual([]);
  });

  it('counts only blank required drafts and carries the list fields', async () => {
    const id = await addAttempt({ location: 'Brooklyn', salaryMin: 100000, handoff: 'newQuestions', endedAt: new Date() });
    await t.db.insert(applicationDrafts).values([
      { applicationId: id, question: 'Q1', answer: null, required: true },
      { applicationId: id, question: 'Q2', answer: 'Yes', required: true },
      { applicationId: id, question: 'Q3', answer: null, required: true },
      { applicationId: id, question: 'Pronouns', answer: null, required: false },
    ]);
    expect((await list('tab=needsYou')).items[0]).toEqual({
      id, title: 'Engineer', companyName: 'Acme', mode: 'A', status: 'stopped', error: null, handoff: 'newQuestions', appliedAt: null,
      location: 'Brooklyn', salaryMin: 100000, salaryMax: null, unansweredDrafts: 2,
    });
  });

  it('pages Applied without skipping or repeating, even with microsecond and tied timestamps', async () => {
    const made: number[] = [];
    for (const stamp of ['10:00:00.123456', '10:00:00.123999', '10:00:00.123456', '09:00:00']) {
      const id = await addAttempt({ endedAt: new Date() });
      await t.db.execute(sql`UPDATE applications SET "appliedAt" = ${`2026-12-01 ${stamp}+00`}::timestamptz WHERE id = ${id}`);
      made.push(id);
    }
    const seen: number[] = [];
    let cursor: string | null = null;
    do {
      const page = await list(`limit=1${cursor ? `&cursor=${cursor}` : ''}`);
      seen.push(...ids(page));
      cursor = page.nextCursor;
    } while (cursor);
    expect([...seen].sort()).toEqual([...made].sort());
    expect(seen.at(-1)).toBe(made[3]);
  });
});

describe('GET /applications/:id', () => {
  it('returns drafts while unsent, answers sent, resume name and cover letter flag', async () => {
    const id = await addAttempt({ coverLetterKey: 'covers/1/x.pdf', summary: 'Build things' });
    await t.db.insert(applicationDrafts).values({
      applicationId: id, question: 'Why us?', answer: null, source: null, confidence: null, saveToBank: true, required: true,
    });
    await t.db.insert(applicationAnswers).values({ applicationId: id, question: 'Name', answer: 'Joey' });
    const detail = (await t.app.inject({ method: 'GET', url: `/api/v1/applications/${id}` })).json();
    expect(detail).toMatchObject({
      id, url: 'https://example.com/j', workSetup: 'remote', summary: 'Build things', hasCoverLetter: true,
      resumeName: 'CV.pdf', capUsed: 0, unansweredDrafts: 1,
      answers: [{ question: 'Name', answer: 'Joey' }],
      drafts: [{ question: 'Why us?', answer: null, source: null, confidence: null, saveToBank: true, required: true }],
    });
  });

  it('drops drafts once submitted, and counts capUsed by company inside the window', async () => {
    const id = await addAttempt(submitted(1));
    await t.db.insert(applicationDrafts).values({ applicationId: id, question: 'Q', answer: 'A' });
    await addAttempt(submitted(30));
    await addAttempt(submitted(200));
    await addAttempt();
    const other = (await t.db.insert(companies).values(companyRow('Other')).returning())[0]!.id;
    await addAttempt(submitted(1), other);

    const detail = (await t.app.inject({ method: 'GET', url: `/api/v1/applications/${id}` })).json();
    expect(detail.drafts).toEqual([]);
    expect(detail.capUsed).toBe(2);
  });

  it('404s for another user’s application', async () => {
    const id = await addAttempt();
    const [o] = await t.db.insert(users).values({ email: 'o@example.com', fullName: 'O' }).returning();
    const app = buildApp({ db: t.db, storage: t.storage, llm: noLlm, queue: t.queue, userId: o!.id });
    expect((await app.inject({ method: 'GET', url: `/api/v1/applications/${id}` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/api/v1/applications?tab=needsYou' })).json().items).toEqual([]);
    await app.close();
  });
});
