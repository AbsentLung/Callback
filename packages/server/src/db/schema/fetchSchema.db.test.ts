import { eq } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { createDb } from '../client.js';
import { testDatabaseUrl } from '../testDb.js';
import { companies, companyBoards, jobs, sources, users, userWatchCompanies } from './index.js';
import { companyRow } from '../companies.js';

const { db, pool } = createDb(testDatabaseUrl);

async function companyAndSource(tag: string) {
  const [company] = await db.insert(companies).values(companyRow(`Co ${tag}`)).returning();
  const [source] = await db.insert(sources).values({ name: `Src ${tag}`, kind: 'board' }).returning();
  return { companyId: company!.id, sourceId: source!.id };
}

describe('fetch schema', () => {
  afterAll(() => pool.end());

  it('defaults a job to unknown level and employment type', async () => {
    const ids = await companyAndSource('defaults');
    const [job] = await db
      .insert(jobs)
      .values({ ...ids, externalId: '1', url: 'https://x', title: 'SWE', titleKey: 'swe', raw: {} })
      .returning();
    expect(job).toMatchObject({ level: 'unknown', employmentType: 'unknown', minYears: null, postedAt: null });
  });

  it('allows one board token per source', async () => {
    const ids = await companyAndSource('boards');
    await db.insert(companyBoards).values({ ...ids, boardToken: 'gitlab' });
    await expect(db.insert(companyBoards).values({ ...ids, boardToken: 'gitlab' })).rejects.toThrow();
  });

  it('removes a watch-list row when its user is deleted', async () => {
    const { companyId } = await companyAndSource('watch');
    const [user] = await db.insert(users).values({ email: 'watch@example.com', fullName: 'W' }).returning();
    await db.insert(userWatchCompanies).values({ userId: user!.id, companyId });
    await expect(db.insert(userWatchCompanies).values({ userId: user!.id, companyId })).rejects.toThrow();
    await db.delete(users).where(eq(users.id, user!.id));
    const left = await db.select().from(userWatchCompanies).where(eq(userWatchCompanies.userId, user!.id));
    expect(left).toEqual([]);
  });
});
