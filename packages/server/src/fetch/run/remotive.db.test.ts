import { and, eq, isNull } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resetDb } from '../../core/testApp.js';
import { createDb } from '../../db/client.js';
import { jobs, sources } from '../../db/schema/index.js';
import { testDatabaseUrl } from '../../db/testDb.js';
import { remotive } from '../sources/remotive.js';
import { fakeHttp, loadFixture } from '../sources/testing.js';
import { fetchBoards, windowOf } from './fetchBoards.js';
import { loadLocationResolver } from './fetchCompany.js';

const { db, pool } = createDb(testDatabaseUrl);
const fixture = loadFixture('remotive-feed.json') as { jobs: Record<string, unknown>[] };
const ids = fixture.jobs.map((j) => String(j.id));
let clock = Date.UTC(2026, 11, 28, 0);
const events: string[] = [];

const run = async (body: unknown, hoursLater: number) => {
  clock += hoursLater * 3_600_000;
  const http = fakeHttp(body);
  const deps = { db, http, log: (e: string) => void events.push(e), now: () => new Date(clock), timeZone: 'UTC', boardSources: { Remotive: remotive } };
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

  it('calls once per 6-hour window (00, 06, 12, 18 h), manual refreshes included', async () => {
    expect(await run(fixture, 0)).toBe(1);
    expect(await open()).toEqual([...ids].sort());
    expect(await run(fixture, 5.9)).toBe(0);
    expect(events).toContain('fetch.feedThrottled');
    // 06:00 starts the next window, even though under 6 hours have passed since 00:00.
    expect(await run(fixture, 0.1)).toBe(1);
  });

  it('does not skip a run that arrives a little earlier than the last one did', async () => {
    // Last call was 06:00; this one is 11:59, then 12:01.
    expect(await run(fixture, 5.98)).toBe(0);
    expect(await run(fixture, 0.04)).toBe(1);
    clock = Date.UTC(2026, 11, 28, 18);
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

describe('windowOf', () => {
  it('uses the schedule zone’s local clock', () => {
    // 05:59 and 06:01 in New York (UTC-5) fall in different windows; 00:30 is the next day's first.
    expect(windowOf(new Date('2026-12-28T10:59:00Z'), 'America/New_York', 6)).toBe('2026-12-28#0');
    expect(windowOf(new Date('2026-12-28T11:01:00Z'), 'America/New_York', 6)).toBe('2026-12-28#1');
    expect(windowOf(new Date('2026-12-29T05:30:00Z'), 'America/New_York', 6)).toBe('2026-12-29#0');
  });
});
