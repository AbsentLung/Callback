import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resetDb } from '../../core/testApp.js';
import { createDb } from '../../db/client.js';
import {
  applications, companies, jobLocations, jobs, locations, matches, searchProfiles, skills, sources, spExcKeywords, spJobTitles,
  spLocations, userSkills, userWatchCompanies,
} from '../../db/schema/index.js';
import { testDatabaseUrl } from '../../db/testDb.js';
import { rescoreProfile } from './rescore.js';
import { companyRow } from '../../db/companies.js';

const { db, pool } = createDb(testDatabaseUrl);
const now = new Date('2026-12-27T12:00:00Z');
const ids = { user: 0, p1: 0, p2: 0, acme: 0, other: 0, source: 0, brooklyn: 0, london: 0 };
const job: Record<string, number> = {};

async function addJob(name: string, extra: Partial<typeof jobs.$inferInsert> = {}, place = ids.brooklyn) {
  const [row] = await db.insert(jobs).values({
    companyId: ids.acme, sourceId: ids.source, externalId: name, url: `https://x.example/${name}`,
    title: 'Senior Software Engineer', titleKey: 'senior software engineer', summary: 'TypeScript.',
    workSetup: 'hybrid', level: 'senior', salaryMin: 180_000, salaryMax: 220_000, currency: 'USD',
    postedAt: now, firstSeen: now, lastSeen: now, raw: {}, ...extra,
  }).returning();
  await db.insert(jobLocations).values({ jobId: row!.id, locationId: place });
  job[name] = row!.id;
}

const matchFor = async (profileId: number, name: string) =>
  (await db.select().from(matches).where(and(eq(matches.searchProfileId, profileId), eq(matches.jobId, job[name]!))))[0];
const jobsMatched = async (profileId: number) =>
  (await db.select({ jobId: matches.jobId }).from(matches).where(eq(matches.searchProfileId, profileId)))
    .map((m) => Object.keys(job).find((k) => job[k] === m.jobId)).sort();

describe('rescoreProfile', () => {
  beforeAll(async () => {
    ids.user = await resetDb(db);
    const idOf = async (t: typeof sources | typeof locations, name: string) =>
      (await db.select({ id: t.id }).from(t).where(eq(t.name, name)))[0]!.id;
    ids.source = await idOf(sources, 'Greenhouse');
    ids.brooklyn = await idOf(locations, 'Brooklyn');
    ids.london = await idOf(locations, 'London');
    ids.acme = (await db.insert(companies).values(companyRow('Acme')).returning())[0]!.id;
    ids.other = (await db.insert(companies).values(companyRow('Other')).returning())[0]!.id;
    await db.insert(userWatchCompanies).values({ userId: ids.user, companyId: ids.acme });
    const [ts] = await db.select().from(skills).where(eq(skills.name, 'TypeScript'));
    await db.insert(userSkills).values({ userId: ids.user, skillId: ts!.id, years: 5 });
    const profile = async () => {
      const [p] = await db.insert(searchProfiles).values({ userId: ids.user, name: 'SWE', salaryFloor: 150_000 }).returning();
      await db.insert(spJobTitles).values({ searchProfileId: p!.id, title: 'Senior Software Engineer' });
      await db.insert(spLocations).values({ searchProfileId: p!.id, locationId: await idOf(locations, 'New York City') });
      return p!.id;
    };
    ids.p1 = await profile();
    ids.p2 = await profile();

    await addJob('fit');
    await addJob('london', {}, ids.london);
    await addJob('closed', { closedAt: now });
    await addJob('copy', { duplicateOf: job.fit });
    await addJob('unwatched', { companyId: ids.other });
  });
  afterAll(() => pool.end());

  it('matches only open, primary jobs at watched companies that pass the dealbreakers', async () => {
    expect(await rescoreProfile(db, ids.p1, now)).toEqual({ scored: 1, excluded: 1, created: 1, removed: 0 });
    expect(await jobsMatched(ids.p1)).toEqual(['fit']);
    const m = await matchFor(ids.p1, 'fit');
    expect(m).toMatchObject({ state: 'new', pickedAt: null });
    // Everything matches except years: no work history and no "N years" in the posting, so neutral.
    expect(m!.score).toBe(95);
  });

  it('only updates the score on a rescore, keeping the user\'s state, vote and fit note', async () => {
    await db.update(matches).set({ state: 'saved', vote: 1, fitNote: 'Good fit.', score: 1 })
      .where(eq(matches.id, (await matchFor(ids.p1, 'fit'))!.id));
    expect((await rescoreProfile(db, ids.p1, now))!.created).toBe(0);
    expect(await matchFor(ids.p1, 'fit')).toMatchObject({ state: 'saved', vote: 1, fitNote: 'Good fit.' });
    expect((await matchFor(ids.p1, 'fit'))!.score).toBe(95);
  });

  it('creates a match as skipped when the job is skipped on another of the user\'s profiles, and never un-skips', async () => {
    await addJob('fresh');
    await rescoreProfile(db, ids.p2, now);
    await db.update(matches).set({ state: 'skipped' }).where(eq(matches.id, (await matchFor(ids.p2, 'fresh'))!.id));
    await rescoreProfile(db, ids.p1, now);
    expect((await matchFor(ids.p1, 'fresh'))!.state).toBe('skipped');

    await db.update(matches).set({ state: 'new' }).where(eq(matches.id, (await matchFor(ids.p2, 'fresh'))!.id));
    await rescoreProfile(db, ids.p1, now);
    expect((await matchFor(ids.p1, 'fresh'))!.state).toBe('skipped');
  });

  it('removes untouched new matches that a new dealbreaker excludes, but keeps voted ones', async () => {
    await addJob('php', { summary: 'Mostly PHP.' });
    await addJob('phpVoted', { summary: 'Some PHP too.' });
    await rescoreProfile(db, ids.p1, now);
    await db.update(matches).set({ vote: -1 }).where(eq(matches.id, (await matchFor(ids.p1, 'phpVoted'))!.id));

    await db.insert(spExcKeywords).values({ searchProfileId: ids.p1, keyword: 'php' });
    expect((await rescoreProfile(db, ids.p1, now))!.removed).toBe(1);
    expect(await jobsMatched(ids.p1)).toEqual(['fit', 'fresh', 'phpVoted']);
  });

  it('keeps excluded matches that were picked or have an application, instead of failing the rescore', async () => {
    await addJob('kotlin', { summary: 'Kotlin.' });
    await addJob('kotlinApplied', { summary: 'Kotlin.' });
    await addJob('kotlinPicked', { summary: 'Kotlin.' });
    await rescoreProfile(db, ids.p1, now);
    const applied = (await matchFor(ids.p1, 'kotlinApplied'))!;
    // An attempt that hasn't been submitted yet: the match is still `new`.
    await db.insert(applications).values({
      matchId: applied.id, mode: 'A', resumeKey: 'resumes/1/r.pdf', title: 'Senior Software Engineer',
      companyName: 'Acme', url: 'https://x.example/kotlinApplied', workSetup: 'hybrid',
    });
    await db.update(matches).set({ pickedAt: now }).where(eq(matches.id, (await matchFor(ids.p1, 'kotlinPicked'))!.id));

    await db.insert(spExcKeywords).values({ searchProfileId: ids.p1, keyword: 'kotlin' });
    expect((await rescoreProfile(db, ids.p1, now))!.removed).toBe(1);
    const left = await jobsMatched(ids.p1);
    expect(left).toContain('kotlinApplied');
    expect(left).toContain('kotlinPicked');
    expect(left).not.toContain('kotlin');
  });

  it('returns null for a profile that no longer exists', async () => {
    expect(await rescoreProfile(db, 999_999, now)).toBeNull();
  });
});
