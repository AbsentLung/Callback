import { and, count, eq, isNull } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resetDb } from '../../core/testApp.js';
import { createDb } from '../../db/client.js';
import { companyRow } from '../../db/companies.js';
import { companies, jobs, sourceItems, sources } from '../../db/schema/index.js';
import { testDatabaseUrl } from '../../db/testDb.js';
import { hackerNews } from '../sources/hackerNews.js';
import { fakeHttpByUrl, loadFixture } from '../sources/testing.js';
import { fetchBoards } from './fetchBoards.js';
import { loadLocationResolver } from './fetchCompany.js';

const { db, pool } = createDb(testDatabaseUrl);
const fixture = loadFixture('hn-thread.json') as Record<string, unknown>;
const threadStart = new Date(1796140900 * 1000);
let hnId = 0;

const run = async (bodies: Record<string, unknown>) => {
  const http = fakeHttpByUrl(bodies);
  const deps = { db, http, log: () => {}, now: () => new Date('2026-12-28T12:00:00Z'), boardSources: { 'Hacker News': hackerNews } };
  const [result] = await fetchBoards(deps, await loadLocationResolver(db));
  return { result: result!, http };
};
const openHn = async () =>
  (await db.select({ n: count() }).from(jobs).where(and(eq(jobs.sourceId, hnId), isNull(jobs.closedAt))))[0]!.n;

describe('Hacker News through the board path', () => {
  beforeAll(async () => {
    await resetDb(db);
    hnId = (await db.select().from(sources).where(eq(sources.name, 'Hacker News')))[0]!.id;
    const [old] = await db.insert(companies).values(companyRow('Old Co')).returning();
    // A job from last month's thread.
    await db.insert(jobs).values({
      companyId: old!.id, sourceId: hnId, externalId: '1:0', url: 'https://x.example', title: 'SWE', titleKey: 'swe',
      postedAt: new Date(threadStart.getTime() - 86_400_000), raw: {},
    });
  });
  afterAll(() => pool.end());

  it('saves one job per role, records seen comments, and closes last thread’s jobs despite an invalid comment', async () => {
    const broken = { ...fixture, 'https://hacker-news.firebaseio.com/v0/item/50717119.json': { id: 50717119 } };
    const { result } = await run(broken);
    expect(result).toMatchObject({ source: 'Hacker News', invalid: 1, unparsed: 5, inserted: 21, closed: 1 });
    expect(await openHn()).toBe(21);
    expect((await db.select({ n: count() }).from(sourceItems).where(eq(sourceItems.sourceId, hnId)))[0]!.n).toBe(19);
    expect((await db.select().from(companies).where(eq(companies.nameKey, 'exponent')))).toHaveLength(1);
  });

  it('next run fetches only comments not yet handled', async () => {
    const { result, http } = await run(fixture);
    // The thread lookup, the 5 unread comments and the one that was invalid.
    expect(http.urls).toHaveLength(2 + 6);
    expect(result).toMatchObject({ inserted: 1, invalid: 0 });
    expect(await openHn()).toBe(22);
  });
});
