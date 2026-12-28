import { eq, isNotNull } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resetDb } from '../../core/testApp.js';
import { createDb } from '../../db/client.js';
import { companies, jobs, matches, searchProfiles, sources, users, userWatchCompanies } from '../../db/schema/index.js';
import { testDatabaseUrl } from '../../db/testDb.js';
import { choosePicks, dailyPick } from './dailyPick.js';
import { companyRow } from '../../db/companies.js';

describe('choosePicks', () => {
  const c = (matchId: number, jobId: number, score: number, hasSalary = true, userId = 1) =>
    ({ matchId, jobId, userId, score, hasSalary, hasFitNote: false });

  it('counts a job once, on its best-scoring match', () => {
    const picks = choosePicks([c(1, 10, 70), c(2, 10, 90), c(3, 11, 80)], 10, new Set());
    expect(picks.get(1)).toEqual([2, 3]);
  });

  it('puts salaried jobs first, then score, and stops at the limit', () => {
    const picks = choosePicks([c(1, 10, 99, false), c(2, 11, 50), c(3, 12, 60), c(4, 13, 40)], 2, new Set());
    expect(picks.get(1)).toEqual([3, 2]);
  });

  it('keeps users apart and skips the ones asked to', () => {
    const picks = choosePicks([c(1, 10, 50, true, 1), c(2, 10, 50, true, 2), c(3, 11, 50, true, 3)], 10, new Set([3]));
    expect([...picks.keys()]).toEqual([1, 2]);
  });
});

const { db, pool } = createDb(testDatabaseUrl);
const day = (d: number, h = 5) => new Date(Date.UTC(2026, 11, d, h));
const ids = { user: 0, other: 0, p1: 0, p2: 0, p3: 0, company: 0, source: 0 };
let n = 0;

async function match(profileId: number, score: number, extra: { job?: Partial<typeof jobs.$inferInsert>; state?: 'new' | 'saved'; jobId?: number } = {}) {
  const jobId = extra.jobId ?? (await db.insert(jobs).values({
    companyId: ids.company, sourceId: ids.source, externalId: `j${++n}`, url: 'https://x.example', title: 'SWE',
    titleKey: 'swe', salaryMin: 150_000, raw: {}, ...extra.job,
  }).returning())[0]!.id;
  const [m] = await db.insert(matches).values({ searchProfileId: profileId, jobId, score, state: extra.state ?? 'new' }).returning();
  return { matchId: m!.id, jobId };
}

const pickedMatchIds = async () =>
  (await db.select({ id: matches.id }).from(matches).where(isNotNull(matches.pickedAt))).map((m) => m.id).sort((a, b) => a - b);

describe('dailyPick', () => {
  const m: Record<string, { matchId: number; jobId: number }> = {};

  beforeAll(async () => {
    ids.user = await resetDb(db);
    ids.other = (await db.insert(users).values({ email: 'other@example.com', fullName: 'O' }).returning())[0]!.id;
    const profile = async (userId: number) =>
      (await db.insert(searchProfiles).values({ userId, name: 'P', salaryFloor: 1 }).returning())[0]!.id;
    [ids.p1, ids.p2, ids.p3] = [await profile(ids.user), await profile(ids.user), await profile(ids.other)];
    ids.company = (await db.insert(companies).values(companyRow('Acme')).returning())[0]!.id;
    ids.source = (await db.select().from(sources).where(eq(sources.name, 'Greenhouse')))[0]!.id;
    // Career-page jobs only reach users watching the company.
    await db.insert(userWatchCompanies).values([{ userId: ids.user, companyId: ids.company }, { userId: ids.other, companyId: ids.company }]);

    m.top = await match(ids.p1, 90);
    m.topOnP2 = await match(ids.p2, 95, { jobId: m.top.jobId });
    m.noSalary = await match(ids.p1, 99, { job: { salaryMin: null } });
    m.closed = await match(ids.p1, 98, { job: { closedAt: day(20) } });
    m.savedElsewhere = await match(ids.p1, 97);
    await match(ids.p2, 50, { jobId: m.savedElsewhere.jobId, state: 'saved' });
    for (let i = 0; i < 12; i++) m[`filler${i}`] = await match(ids.p1, 60 - i);
    m.otherUser = await match(ids.p3, 10);
  });
  afterAll(() => pool.end());

  it('picks about 10 per user, each job once on its best match, salaried first', async () => {
    expect(await dailyPick(db, { now: day(27) })).toMatchObject({ users: 2, picked: 11 });
    const expected = [m.topOnP2, ...Array.from({ length: 9 }, (_, i) => m[`filler${i}`]), m.otherUser];
    expect(await pickedMatchIds()).toEqual(expected.map((x) => x!.matchId).sort((a, b) => a - b));
  });

  it('never picks closed jobs, jobs acted on elsewhere, or the other match of a picked job', async () => {
    const picked = await pickedMatchIds();
    for (const k of ['closed', 'savedElsewhere', 'top']) expect(picked).not.toContain(m[k]!.matchId);
  });

  it('does nothing when run again the same morning', async () => {
    expect(await dailyPick(db, { now: day(27, 7) })).toMatchObject({ users: 0, picked: 0 });
  });

  it('picks the next ones the following day, ending with the no-salary job', async () => {
    expect(await dailyPick(db, { now: day(28) })).toMatchObject({ users: 1, picked: 4 });
    const picked = await pickedMatchIds();
    for (const k of ['filler9', 'filler10', 'filler11', 'noSalary']) expect(picked).toContain(m[k]!.matchId);
  });
});
