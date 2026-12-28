import { and, eq, isNull } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resetDb } from '../../core/testApp.js';
import { createDb } from '../../db/client.js';
import { jobs, sources } from '../../db/schema/index.js';
import { testDatabaseUrl } from '../../db/testDb.js';
import { remotive } from '../sources/remotive.js';
import { fakeHttp, loadFixture } from '../sources/testing.js';
import { fetchBoards } from './fetchBoards.js';
import { loadLocationResolver } from './fetchCompany.js';

const { db, pool } = createDb(testDatabaseUrl);
const fixture = loadFixture('remotive-feed.json') as { jobs: Record<string, unknown>[] };
const ids = fixture.jobs.map((j) => String(j.id));
let clock = Date.UTC(2026, 11, 28, 0);
const events: string[] = [];

const run = async (body: unknown, hoursLater: number) => {
  clock += hoursLater * 3_600_000;
  const http = fakeHttp(body);
  const deps = { db, http, log: (e: string) => void events.push(e), now: () => new Date(clock), boardSources: { Remotive: remotive } };
  await fetchBoards(deps, await loadLocationResolver(db));
  return http.urls.length;
};
const open = async () => {
  const [src] = await db.select().from(sources).where(eq(sources.name, 'Remotive'));
  return (await db.select({ e: jobs.externalId }).from(jobs).where(and(eq(jobs.sourceId, src!.id), isNull(jobs.closedAt)))).map((r) => r.e).sort();
};
const feedWith = (keep: string[], change: (jobs: Record<string, unknown>[]) => void = () => {}) => {
  const list = structuredClone(fixture.jobs).filter((j) => keep.includes(String(j.id)));
  change(list);
  return { jobs: list };
};

describe('Remotive through the board path', () => {
  beforeAll(async () => { await resetDb(db); });
  afterAll(() => pool.end());

  it('saves the feed, then skips calls until 6 hours have passed (manual refreshes too)', async () => {
    expect(await run(fixture, 0)).toBe(1);
    expect(await open()).toEqual([...ids].sort());
    expect(await run(fixture, 5)).toBe(0);
    expect(events).toContain('fetch.feedThrottled');
    expect(await run(fixture, 1)).toBe(1);
  });

  it('closes jobs that left the feed, keeping ones that were invalid but had a readable id', async () => {
    const [gone, invalid, ...rest] = ids;
    await run(feedWith([invalid!, ...rest], (list) => { delete list[0]!.title; }), 6);
    expect(await open()).toEqual([invalid!, ...rest].sort());
    expect(gone).toBeDefined();
  });

  it('closes nothing when an invalid posting has no readable id', async () => {
    const [, , dropped, ...rest] = ids;
    await run(feedWith(rest, (list) => { delete list[0]!.id; }), 6);
    expect(await open()).toContain(dropped);
  });
});
