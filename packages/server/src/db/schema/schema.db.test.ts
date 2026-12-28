import { sql } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { createDb } from '../client.js';
import { testDatabaseUrl } from '../testDb.js';
import { companies, jobs, matches, searchProfiles, sources, userEducation, users } from './index.js';
import { companyRow } from '../companies.js';

const { db, pool } = createDb(testDatabaseUrl);

describe('schema', () => {
  afterAll(() => pool.end());

  it('has pg_trgm for the answer bank search', async () => {
    const res = await db.execute(sql`select 1 from pg_extension where extname = 'pg_trgm'`);
    expect(res.rowCount).toBe(1);
  });

  it('applies user defaults from the data model', async () => {
    const [user] = await db
      .insert(users)
      .values({ email: 'schema-test@example.com', fullName: 'Test' })
      .returning();
    expect(user).toMatchObject({
      plan: 'free',
      defaultMode: 'A',
      autopilot: 'answeredOnly',
      companyCapMax: 3,
      companyCapDays: 90,
      skipCoverLetter: true,
    });
  });

  it('only allows votes of +1 or -1', async () => {
    const [user] = await db
      .insert(users)
      .values({ email: 'vote-test@example.com', fullName: 'Test' })
      .returning();
    const [profile] = await db
      .insert(searchProfiles)
      .values({ userId: user!.id, name: 'SWE', salaryFloor: 150000 })
      .returning();
    const [source] = await db.insert(sources).values({ name: 'TestSource', kind: 'board' }).returning();
    const [company] = await db.insert(companies).values(companyRow('TestCo')).returning();
    const job = { companyId: company!.id, sourceId: source!.id, externalId: 'x1', url: 'https://x' };
    const [saved] = await db
      .insert(jobs)
      .values({ ...job, title: 'SWE', titleKey: 'swe', raw: {} })
      .returning();
    const base = { searchProfileId: profile!.id, jobId: saved!.id, score: 0.5 };
    await expect(db.insert(matches).values({ ...base, vote: 2 })).rejects.toThrow();
    await expect(db.insert(matches).values({ ...base, vote: -1 })).resolves.toBeDefined();
  });

  it('reads gpa back as a number, not a string', async () => {
    const [user] = await db
      .insert(users)
      .values({ email: 'gpa-test@example.com', fullName: 'Test' })
      .returning();
    const [edu] = await db
      .insert(userEducation)
      .values({ userId: user!.id, school: 'UNH', degree: 'bachelor', gpa: 3.75 })
      .returning();
    expect(edu!.gpa).toBe(3.75);
  });
});
