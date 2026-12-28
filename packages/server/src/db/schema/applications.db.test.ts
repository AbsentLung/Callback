import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb } from '../client.js';
import { testDatabaseUrl } from '../testDb.js';
import { applications, companies, jobs, matches, searchProfiles, sources, users } from './index.js';
import { companyRow } from '../companies.js';

const { db, pool } = createDb(testDatabaseUrl);
let matchId: number;

beforeAll(async () => {
  const [user] = await db
    .insert(users)
    .values({ email: 'attempt-test@example.com', fullName: 'Test' })
    .returning();
  const [profile] = await db
    .insert(searchProfiles)
    .values({ userId: user!.id, name: 'SWE', salaryFloor: 1 })
    .returning();
  const [source] = await db.insert(sources).values({ name: 'AttemptSource', kind: 'board' }).returning();
  const [company] = await db.insert(companies).values(companyRow('AttemptCo')).returning();
  const [job] = await db
    .insert(jobs)
    .values({
      companyId: company!.id, sourceId: source!.id, externalId: 'a1', url: 'https://x',
      title: 'SWE', titleKey: 'swe', raw: {},
    })
    .returning();
  const [match] = await db
    .insert(matches)
    .values({ searchProfileId: profile!.id, jobId: job!.id, score: 1 })
    .returning();
  matchId = match!.id;
});
afterAll(() => pool.end());

const attempt = (fields: Partial<typeof applications.$inferInsert>) =>
  db.insert(applications).values({
    matchId, mode: 'A', resumeKey: 'resumes/1/a.pdf', resumeName: 'CV.pdf', title: 'SWE',
    companyName: 'AttemptCo', url: 'https://x', workSetup: 'remote', ...fields,
  }).returning();

describe('applications attempt state', () => {
  it('starts running: no end, cancel, error or dismissal', async () => {
    const [row] = await attempt({});
    expect(row).toMatchObject({
      endedAt: null, cancelledAt: null, error: null, dismissedAt: null, resumeName: 'CV.pdf',
    });
  });

  it('allows a failed attempt with an error', async () => {
    await expect(attempt({ endedAt: new Date(), error: 'Form changed' })).resolves.toHaveLength(1);
  });

  it('refuses submitted or cancelled attempts that have not ended', async () => {
    await expect(attempt({ appliedAt: new Date() })).rejects.toThrow();
    await expect(attempt({ cancelledAt: new Date() })).rejects.toThrow();
    const now = new Date();
    await expect(attempt({ cancelledAt: now, endedAt: now })).resolves.toHaveLength(1);
  });
});
