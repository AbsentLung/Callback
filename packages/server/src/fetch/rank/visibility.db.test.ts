import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resetDb } from '../../core/testApp.js';
import { createDb } from '../../db/client.js';
import { companyRow } from '../../db/companies.js';
import { companies, jobs, matches, searchProfiles, sources, users, userWatchCompanies } from '../../db/schema/index.js';
import { testDatabaseUrl } from '../../db/testDb.js';
import { dailyPick } from './dailyPick.js';
import { visibleTo } from './visibility.js';

const { db, pool } = createDb(testDatabaseUrl);
const day = (d: number) => new Date(Date.UTC(2026, 11, d));
const ids = { joey: 0, watcher: 0, acme: 0, profile: 0 };
const job: Record<string, number> = {};

const visible = async (userId: number) =>
  (await db.select({ e: jobs.externalId }).from(jobs).where(visibleTo(userId))).map((r) => r.e).sort();

describe('which copy of a job a user sees', () => {
  beforeAll(async () => {
    ids.joey = await resetDb(db);
    ids.watcher = (await db.insert(users).values({ email: 'w@example.com', fullName: 'W' }).returning())[0]!.id;
    ids.acme = (await db.insert(companies).values(companyRow('Acme')).returning())[0]!.id;
    const src = async (name: string) => (await db.select().from(sources).where(eq(sources.name, name)))[0]!.id;
    const add = async (externalId: string, source: string, firstSeen: Date, duplicateOf: number | null = null) => {
      const [j] = await db.insert(jobs).values({
        companyId: ids.acme, sourceId: await src(source), externalId, url: 'https://x.example', title: 'SWE',
        titleKey: 'swe', salaryMin: 150_000, firstSeen, duplicateOf, raw: {},
      }).returning();
      job[externalId] = j!.id;
    };
    await add('gh', 'Greenhouse', day(1));
    await add('remotive', 'Remotive', day(2), job.gh);
    await add('hn', 'Hacker News', day(3), job.gh);
    // A board job copied on another board: the copy never shows, the board primary reaches everyone.
    await add('boardPrimary', 'Remotive', day(1));
    await add('boardCopy', 'Hacker News', day(2), job.boardPrimary);
    await db.insert(userWatchCompanies).values([{ userId: ids.joey, companyId: ids.acme }, { userId: ids.watcher, companyId: ids.acme }]);
    ids.profile = (await db.insert(searchProfiles).values({ userId: ids.joey, name: 'P', salaryFloor: 1 }).returning())[0]!.id;
  });
  afterAll(() => pool.end());

  it('shows watchers the career-page primary only', async () => {
    expect(await visible(ids.joey)).toEqual(['boardPrimary', 'gh']);
  });

  it('after unwatching, shows the first board copy instead, for that user only', async () => {
    await db.delete(userWatchCompanies).where(eq(userWatchCompanies.userId, ids.joey));
    expect(await visible(ids.joey)).toEqual(['boardPrimary', 'remotive']);
    expect(await visible(ids.watcher)).toEqual(['boardPrimary', 'gh']);
  });

  it('falls back to the next copy when the first one closes', async () => {
    await db.update(jobs).set({ closedAt: day(4) }).where(eq(jobs.id, job.remotive!));
    expect(await visible(ids.joey)).toEqual(['boardPrimary', 'hn']);
  });

  it('lets the daily pick pick a copy that stands in for a hidden primary', async () => {
    const [m] = await db.insert(matches).values({ searchProfileId: ids.profile, jobId: job.hn!, score: 80 }).returning();
    await db.insert(matches).values({ searchProfileId: ids.profile, jobId: job.gh!, score: 90 });
    expect(await dailyPick(db, { now: day(5) })).toMatchObject({ picked: 1 });
    const [picked] = await db.select().from(matches).where(eq(matches.id, m!.id));
    expect(picked!.pickedAt).toEqual(day(5));
  });
});
