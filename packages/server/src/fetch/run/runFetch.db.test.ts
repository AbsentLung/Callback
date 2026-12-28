import { and, eq, isNull } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from '../../core/testApp.js';
import { createDb } from '../../db/client.js';
import {
  companies, companyBoards, jobs, searchProfiles, sources, users, userWatchCompanies,
} from '../../db/schema/index.js';
import { testDatabaseUrl } from '../../db/testDb.js';
import type { BoardResult, JobSource, CareerPageName, SourcePosting } from '../sources/types.js';
import type { Log } from './log.js';
import { runFetch } from './runFetch.js';
import { companyRow } from '../../db/companies.js';

const { db, pool } = createDb(testDatabaseUrl);

const posting = (externalId: string): SourcePosting => ({
  externalId, url: `https://x.example/${externalId}`, title: `Engineer ${externalId}`,
  descriptionHtml: '<p>Build things.</p>', locationNames: ['London, UK'], workSetup: 'onsite',
  employment: 'fullTime', pay: null, postedAt: null, raw: { externalId },
});

// Each board token maps to what the fake source returns, or an error to throw.
let boards: Record<string, BoardResult | Error> = {};
const fakeSource = (name: CareerPageName): JobSource => ({
  name,
  async fetchBoard(_http, token) {
    const result = boards[token] ?? { postings: [], invalidCount: 0 };
    if (result instanceof Error) throw result;
    return result;
  },
});
const ok = (...ids: string[]): BoardResult => ({ postings: ids.map(posting), invalidCount: 0 });

const events: { event: string; fields: Record<string, unknown> }[] = [];
const log: Log = (event, fields = {}) => events.push({ event, fields });
const sent: unknown[] = [];
const queue = { send: async (name: string, data: unknown) => void sent.push({ name, data }) };
let clock = Date.UTC(2026, 11, 27);
const deps = () => ({
  db, http: { getJson: async () => null }, log, now: () => new Date((clock += 60_000)),
  sources: { Greenhouse: fakeSource('Greenhouse'), Lever: fakeSource('Lever') },
});

const ids = { joey: 0, other: 0, joeyProfile: 0, otherProfile: 0, acme: 0, beta: 0, gamma: 0 };

const openExternalIds = async (companyId: number) =>
  (await db.select({ e: jobs.externalId }).from(jobs)
    .where(and(eq(jobs.companyId, companyId), isNull(jobs.closedAt)))).map((r) => r.e).sort();

describe('runFetch', () => {
  beforeAll(async () => {
    ids.joey = await resetDb(db);
    ids.other = (await db.insert(users).values({ email: 'other@example.com', fullName: 'O' }).returning())[0]!.id;
    const profile = async (userId: number) =>
      (await db.insert(searchProfiles).values({ userId, name: 'SWE', salaryFloor: 100000 }).returning())[0]!.id;
    ids.joeyProfile = await profile(ids.joey);
    ids.otherProfile = await profile(ids.other);
    const company = async (name: string) => (await db.insert(companies).values(companyRow(name)).returning())[0]!.id;
    ids.acme = await company('Acme');
    ids.beta = await company('Beta');
    ids.gamma = await company('Gamma');
    const src = async (name: string) => (await db.select().from(sources).where(eq(sources.name, name)))[0]!.id;
    await db.insert(companyBoards).values([
      { companyId: ids.acme, sourceId: await src('Greenhouse'), boardToken: 'acme-1' },
      { companyId: ids.acme, sourceId: await src('Greenhouse'), boardToken: 'acme-2' },
      { companyId: ids.acme, sourceId: await src('HiringCafe'), boardToken: 'acme-hc' },
      { companyId: ids.beta, sourceId: await src('Lever'), boardToken: 'beta' },
      { companyId: ids.gamma, sourceId: await src('Lever'), boardToken: 'gamma' },
    ]);
    await db.insert(userWatchCompanies).values([
      { userId: ids.joey, companyId: ids.acme },
      { userId: ids.joey, companyId: ids.beta },
      { userId: ids.other, companyId: ids.gamma },
    ]);
  });
  beforeEach(() => {
    events.length = 0;
    sent.length = 0;
  });
  afterAll(() => pool.end());

  it('fetches every watched company, skips sources with no fetcher, then queues rescores', async () => {
    boards = { 'acme-1': ok('a1', 'a2'), 'acme-2': ok('a3'), beta: ok('b1'), gamma: ok('g1') };
    await runFetch(deps(), queue, {});
    expect(await openExternalIds(ids.acme)).toEqual(['a1', 'a2', 'a3']);
    expect(await openExternalIds(ids.gamma)).toEqual(['g1']);
    expect(events.find((e) => e.event === 'fetch.sourceSkipped')?.fields).toMatchObject({ source: 'HiringCafe' });
    expect(sent).toEqual([
      { name: 'rescore', data: { searchProfileId: ids.joeyProfile } },
      { name: 'rescore', data: { searchProfileId: ids.otherProfile } },
    ]);
  });

  it('closes nothing on a source when one of its boards fails', async () => {
    boards = { 'acme-1': ok('a1'), 'acme-2': new Error('HTTP 503'), beta: ok() };
    await runFetch(deps(), queue, {});
    expect(await openExternalIds(ids.acme)).toEqual(['a1', 'a2', 'a3']);
    expect(events.some((e) => e.event === 'fetch.boardFailed' && e.fields.boardToken === 'acme-2')).toBe(true);
  });

  it('closes nothing when a posting failed validation', async () => {
    boards = { 'acme-1': { postings: [posting('a1')], invalidCount: 1 }, 'acme-2': ok() };
    await runFetch(deps(), queue, {});
    expect(await openExternalIds(ids.acme)).toEqual(['a1', 'a2', 'a3']);
  });

  it('closes jobs that are gone once every board answers cleanly', async () => {
    boards = { 'acme-1': ok('a1'), 'acme-2': ok('a3'), beta: ok('b1') };
    await runFetch(deps(), queue, {});
    expect(await openExternalIds(ids.acme)).toEqual(['a1', 'a3']);
  });

  it('with a search profile, fetches only its owner\'s companies and rescores only that profile', async () => {
    boards = { 'acme-1': ok('a1'), 'acme-2': ok('a3'), beta: ok('b1'), gamma: ok() };
    await runFetch(deps(), queue, { searchProfileId: ids.otherProfile });
    expect(events.find((e) => e.event === 'fetch.started')?.fields).toMatchObject({ companies: 1 });
    expect(sent).toEqual([{ name: 'rescore', data: { searchProfileId: ids.otherProfile } }]);
  });

  it('does nothing for a search profile that no longer exists', async () => {
    await runFetch(deps(), queue, { searchProfileId: 999_999 });
    expect(sent).toEqual([]);
  });
});
