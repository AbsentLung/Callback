import { eq, inArray } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import {
  companies, companyMarkets, jobLocations, jobs, locationAncestors, locations, searchProfiles, skills, spExcCompanies,
  spExcCompanySizes, spExcKeywords, spExcMarkets, spExcSkills, spExcSources, spJobTitles, spLocations, userSkills,
  users, userWorkHistory,
} from '../../db/schema/index.js';
import { detectLevel, titleKey } from '../normalize/title.js';
import { yearsOfExperience } from './experience.js';
import type { JobForScoring, ProfileContext } from './score.js';
import { createSkillMatcher } from './skills.js';
import { visibleTo } from './visibility.js';

export type ScoringInput = { userId: number; ctx: ProfileContext; jobs: (JobForScoring & { id: number })[] };

const ids = <T>(rows: T[], pick: (r: T) => number) => new Set(rows.map(pick));

async function loadAncestors(db: Db, locationIds: number[]): Promise<(id: number) => Set<number>> {
  const rows = locationIds.length
    ? await db.select().from(locationAncestors).where(inArray(locationAncestors.descendantId, locationIds))
    : [];
  const byDescendant = new Map<number, Set<number>>();
  for (const r of rows) byDescendant.set(r.descendantId, (byDescendant.get(r.descendantId) ?? new Set()).add(r.ancestorId));
  // The closure table holds each place at depth 0, but keep "itself" even if a row is missing.
  return (id) => new Set([id, ...(byDescendant.get(id) ?? [])]);
}

async function loadKinds(db: Db, locationIds: number[]): Promise<ProfileContext['kindOf']> {
  const rows = locationIds.length
    ? await db.select({ id: locations.id, kind: locations.kind }).from(locations).where(inArray(locations.id, locationIds))
    : [];
  const kinds = new Map(rows.map((r) => [r.id, r.kind]));
  return (id) => kinds.get(id);
}

// Jobs from any job board or a watched company's career page, one per opening (see visibleTo).
async function candidateJobs(db: Db, userId: number) {
  const rows = await db
    .select({
      id: jobs.id, companyId: jobs.companyId, sourceId: jobs.sourceId, companySizeId: companies.companySizeId,
      title: jobs.title, titleKey: jobs.titleKey, summary: jobs.summary, workSetup: jobs.workSetup,
      employmentType: jobs.employmentType, level: jobs.level, minYears: jobs.minYears,
      salaryMin: jobs.salaryMin, salaryMax: jobs.salaryMax, currency: jobs.currency,
      postedAt: jobs.postedAt, firstSeen: jobs.firstSeen,
    })
    .from(jobs)
    .innerJoin(companies, eq(companies.id, jobs.companyId))
    .where(visibleTo(userId));
  const places = rows.length
    ? await db.select().from(jobLocations).where(inArray(jobLocations.jobId, rows.map((r) => r.id)))
    : [];
  const companyIds = [...new Set(rows.map((r) => r.companyId))];
  const marketRows = companyIds.length
    ? await db.select().from(companyMarkets).where(inArray(companyMarkets.companyId, companyIds))
    : [];
  const byJob = new Map<number, { locationId: number; remote: boolean }[]>();
  for (const p of places) byJob.set(p.jobId, [...(byJob.get(p.jobId) ?? []), { locationId: p.locationId, remote: p.remote }]);
  const byCompany = new Map<number, number[]>();
  for (const m of marketRows) byCompany.set(m.companyId, [...(byCompany.get(m.companyId) ?? []), m.marketId]);
  return rows.map((r) => ({
    ...r, summary: r.summary ?? '', locations: byJob.get(r.id) ?? [], marketIds: byCompany.get(r.companyId) ?? [],
  }));
}

export async function loadScoringInput(db: Db, searchProfileId: number, now: Date): Promise<ScoringInput | null> {
  const [profile] = await db.select().from(searchProfiles).where(eq(searchProfiles.id, searchProfileId));
  if (!profile) return null;
  const [titles, places, exCompanies, exSources, exSizes, exMarkets, exKeywords, exSkills, mySkills, history, allSkills] = await Promise.all([
    db.select().from(spJobTitles).where(eq(spJobTitles.searchProfileId, searchProfileId)),
    db.select().from(spLocations).where(eq(spLocations.searchProfileId, searchProfileId)),
    db.select().from(spExcCompanies).where(eq(spExcCompanies.searchProfileId, searchProfileId)),
    db.select().from(spExcSources).where(eq(spExcSources.searchProfileId, searchProfileId)),
    db.select().from(spExcCompanySizes).where(eq(spExcCompanySizes.searchProfileId, searchProfileId)),
    db.select().from(spExcMarkets).where(eq(spExcMarkets.searchProfileId, searchProfileId)),
    db.select().from(spExcKeywords).where(eq(spExcKeywords.searchProfileId, searchProfileId)),
    db.select({ name: skills.name }).from(spExcSkills).innerJoin(skills, eq(skills.id, spExcSkills.skillId)).where(eq(spExcSkills.searchProfileId, searchProfileId)),
    db.select({ name: skills.name }).from(userSkills).innerJoin(skills, eq(skills.id, userSkills.skillId)).where(eq(userSkills.userId, profile.userId)),
    db.select().from(userWorkHistory).where(eq(userWorkHistory.userId, profile.userId)),
    db.select({ name: skills.name }).from(skills),
  ]);
  const candidates = await candidateJobs(db, profile.userId);
  const [user] = await db.select({ homeLocationId: users.homeLocationId }).from(users).where(eq(users.id, profile.userId));
  const homeLocationId = user?.homeLocationId ?? null;
  const locationIds = [...new Set([
    ...places.map((p) => p.locationId), ...candidates.flatMap((j) => j.locations.map((l) => l.locationId)),
    ...(homeLocationId === null ? [] : [homeLocationId]),
  ])];
  const levels = new Set(titles.map((t) => detectLevel(t.title)).filter((l) => l !== 'unknown'));

  const ctx: ProfileContext = {
    salaryFloor: profile.salaryFloor,
    setupOk: { remote: profile.remoteOk, hybrid: profile.hybridOk, onsite: profile.onsiteOk },
    employmentOk: {
      fullTime: profile.fullTimeOk, partTime: profile.partTimeOk, contract: profile.contractOk, intern: profile.internOk,
    },
    titleKeys: titles.map((t) => titleKey(t.title)).filter(Boolean),
    levels,
    locationIds: ids(places, (p) => p.locationId),
    homeLocationId,
    excludedCompanyIds: ids(exCompanies, (r) => r.companyId),
    excludedSourceIds: ids(exSources, (r) => r.sourceId),
    excludedCompanySizeIds: ids(exSizes, (r) => r.companySizeId),
    excludedMarketIds: ids(exMarkets, (r) => r.marketId),
    excludedKeywords: exKeywords.map((k) => k.keyword),
    excludedSkills: exSkills.map((s) => s.name),
    userSkills: new Set(mySkills.map((s) => s.name.toLowerCase())),
    userYears: yearsOfExperience(history, now),
    ancestorsOf: await loadAncestors(db, locationIds),
    kindOf: await loadKinds(db, locationIds),
    skillsIn: createSkillMatcher(allSkills.map((s) => s.name)),
    now,
  };
  return { userId: profile.userId, ctx, jobs: candidates };
}
