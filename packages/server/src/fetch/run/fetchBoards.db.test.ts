import { and, eq, isNull } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from '../../core/testApp.js';
import { createDb } from '../../db/client.js';
import { companyRow } from '../../db/companies.js';
import {
  companies, companyBoards, jobs, matches, searchProfiles, sources, users, userWatchCompanies,
} from '../../db/schema/index.js';
import { testDatabaseUrl } from '../../db/testDb.js';
import { rescoreProfile } from '../rank/rescore.js';
import type { BoardPosting, BoardResult, BoardSource, FeedResult, JobSource } from '../sources/types.js';
import type { Log } from './log.js';
import { runFetch } from './runFetch.js';

const { db, pool } = createDb(testDatabaseUrl);

const posting = (externalId: string, companyName: string, title = `Engineer ${externalId}`): BoardPosting => ({
  externalId, companyName, url: `https://x.example/${externalId}`, title,
  descriptionHtml: '<p>Build things.</p>', locationNames: ['London, UK'], workSetup: 'onsite',
  employment: 'fullTime', pay: null, postedAt: null, raw: { externalId },
});

let feed: FeedResult | Error = { postings: [], invalidCount: 0, complete: true };
const remotive: BoardSource = {
  name: 'Remotive',
  async fetchFeed() {
    if (feed instanceof Error) throw feed;
    return feed;
  },
};
let acmeBoard: BoardResult = { postings: [], invalidCount: 0 };
const greenhouse: JobSource = { name: 'Greenhouse', fetchBoard: async () => acmeBoard };

const events: string[] = [];
const log: Log = (event) => events.push(event);
const sent: unknown[] = [];
const queue = { send: async (name: string, data: unknown) => void sent.push({ name, data }) };
let clock = Date.UTC(2026, 11, 28);
const deps = () => ({
  db, http: { getJson: async () => null }, log, now: () => new Date((clock += 60_000)),
  sources: { Greenhouse: greenhouse }, boardSources: { Remotive: remotive },
});

const ids = { joey: 0, watcher: 0, noWatches: 0, acme: 0, remotive: 0 };
const open = async () =>
  (await db.select({ e: jobs.externalId, company: companies.name, dup: jobs.duplicateOf })
    .from(jobs).innerJoin(companies, eq(companies.id, jobs.companyId))
    .where(and(eq(jobs.sourceId, ids.remotive), isNull(jobs.closedAt))))
    .sort((a, b) => a.e.localeCompare(b.e));

describe('job boards', () => {
  beforeAll(async () => {
    ids.joey = await resetDb(db);
    const other = (await db.insert(users).values({ email: 'other@example.com', fullName: 'O' }).returning())[0]!.id;
    const profile = async (userId: number) =>
      (await db.insert(searchProfiles).values({ userId, name: 'SWE', salaryFloor: 1 }).returning())[0]!.id;
    ids.watcher = await profile(ids.joey);
    ids.noWatches = await profile(other);
    ids.acme = (await db.insert(companies).values(companyRow('Acme')).returning())[0]!.id;
    const src = async (name: string) => (await db.select().from(sources).where(eq(sources.name, name)))[0]!.id;
    ids.remotive = await src('Remotive');
    await db.insert(companyBoards).values({ companyId: ids.acme, sourceId: await src('Greenhouse'), boardToken: 'acme' });
    await db.insert(userWatchCompanies).values({ userId: ids.joey, companyId: ids.acme });
  });
  beforeEach(() => {
    events.length = 0;
    sent.length = 0;
  });
  afterAll(() => pool.end());

  it('files board jobs under existing or new companies and links copies of career-page jobs', async () => {
    acmeBoard = { postings: [posting('gh-1', 'Acme', 'Platform Engineer')], invalidCount: 0 };
    feed = {
      postings: [posting('r1', 'Acme, Inc.', 'Platform Engineer'), posting('r2', 'Zeta Labs'), posting('r3', 'Zeta Labs LLC')],
      invalidCount: 0, complete: true,
    };
    await runFetch(deps(), queue, {});
    const [gh] = await db.select().from(jobs).where(eq(jobs.externalId, 'gh-1'));
    expect(await open()).toEqual([
      { e: 'r1', company: 'Acme', dup: gh!.id },
      { e: 'r2', company: 'Zeta Labs', dup: null },
      { e: 'r3', company: 'Zeta Labs', dup: null },
    ]);
  });

  it('rescores every profile, watched companies or not', async () => {
    await runFetch(deps(), queue, {});
    expect(sent).toEqual([
      { name: 'rescore', data: { searchProfileId: ids.watcher } },
      { name: 'rescore', data: { searchProfileId: ids.noWatches } },
    ]);
  });

  it('scores board jobs for anyone, career-page jobs only for watchers', async () => {
    await rescoreProfile(db, ids.noWatches, new Date(clock));
    await rescoreProfile(db, ids.watcher, new Date(clock));
    const matched = async (profileId: number) =>
      (await db.select({ e: jobs.externalId }).from(matches).innerJoin(jobs, eq(jobs.id, matches.jobId))
        .where(eq(matches.searchProfileId, profileId))).map((r) => r.e).sort();
    // r1 is a copy of gh-1: the watcher gets the career-page primary, everyone else the copy.
    expect(await matched(ids.noWatches)).toEqual(['r1', 'r2', 'r3']);
    expect(await matched(ids.watcher)).toEqual(['gh-1', 'r2', 'r3']);
  });

  it('closes nothing when the feed is partial, has invalid postings, is empty, or fails', async () => {
    for (const f of [
      { postings: [posting('r2', 'Zeta Labs')], invalidCount: 0, complete: false },
      { postings: [posting('r2', 'Zeta Labs')], invalidCount: 1, complete: true },
      { postings: [], invalidCount: 0, complete: true },
      new Error('HTTP 503'),
    ]) {
      feed = f;
      await runFetch(deps(), queue, {});
      expect((await open()).map((j) => j.e)).toEqual(['r1', 'r2', 'r3']);
    }
    expect(events).toContain('fetch.feedFailed');
  });

  it('closes, across companies, every job missing from a complete feed', async () => {
    feed = { postings: [posting('r2', 'Zeta Labs')], invalidCount: 0, complete: true };
    await runFetch(deps(), queue, {});
    expect((await open()).map((j) => j.e)).toEqual(['r2']);
  });
});
