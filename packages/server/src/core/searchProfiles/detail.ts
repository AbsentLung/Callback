import type { Exclusions, SearchProfile, SearchProfileDetail } from '@callback/shared';
import { and, asc, eq } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import {
  locations, searchProfiles, spExcCompanies, spExcCompanySizes, spExcKeywords, spExcMarkets,
  spExcSkills, spExcSources, spJobTitles, spLocations,
} from '../../db/schema/index.js';
import { notFound } from '../errors.js';
import { ancestorPaths } from '../jobs/picklistRoutes.js';

const toProfile = ({ userId: _userId, ...rest }: typeof searchProfiles.$inferSelect): SearchProfile =>
  rest;

export async function listProfiles(db: Db, userId: number): Promise<SearchProfile[]> {
  const rows = await db
    .select()
    .from(searchProfiles)
    .where(eq(searchProfiles.userId, userId))
    .orderBy(asc(searchProfiles.id));
  return rows.map(toProfile);
}

// Another user's profile is a 404, never a 403, so ids don't leak.
export async function ownProfile(db: Db, userId: number, id: number): Promise<SearchProfile> {
  const [row] = await db
    .select()
    .from(searchProfiles)
    .where(and(eq(searchProfiles.id, id), eq(searchProfiles.userId, userId)));
  if (!row) throw notFound('Search profile');
  return toProfile(row);
}

async function loadLocations(db: Db, profileId: number) {
  const rows = await db
    .select({ id: locations.id, name: locations.name, kind: locations.kind })
    .from(spLocations)
    .innerJoin(locations, eq(locations.id, spLocations.locationId))
    .where(eq(spLocations.searchProfileId, profileId))
    .orderBy(asc(locations.name));
  const paths = await ancestorPaths(db, rows.map((r) => r.id));
  return rows.map((r) => ({ ...r, path: paths.get(r.id)! }));
}

async function loadExclusions(db: Db, profileId: number): Promise<Exclusions> {
  const [keywords, companies, skills, markets, sizes, sources] = await Promise.all([
    db.select().from(spExcKeywords).where(eq(spExcKeywords.searchProfileId, profileId))
      .orderBy(asc(spExcKeywords.id)),
    db.select().from(spExcCompanies).where(eq(spExcCompanies.searchProfileId, profileId)),
    db.select().from(spExcSkills).where(eq(spExcSkills.searchProfileId, profileId)),
    db.select().from(spExcMarkets).where(eq(spExcMarkets.searchProfileId, profileId)),
    db.select().from(spExcCompanySizes).where(eq(spExcCompanySizes.searchProfileId, profileId)),
    db.select().from(spExcSources).where(eq(spExcSources.searchProfileId, profileId)),
  ]);
  const sorted = (ids: number[]) => ids.sort((a, b) => a - b);
  return {
    keywords: keywords.map((r) => r.keyword),
    companyIds: sorted(companies.map((r) => r.companyId)),
    skillIds: sorted(skills.map((r) => r.skillId)),
    marketIds: sorted(markets.map((r) => r.marketId)),
    companySizeIds: sorted(sizes.map((r) => r.companySizeId)),
    sourceIds: sorted(sources.map((r) => r.sourceId)),
  };
}

export async function loadDetail(db: Db, profile: SearchProfile): Promise<SearchProfileDetail> {
  const [titles, profileLocations, exclusions] = await Promise.all([
    db.select().from(spJobTitles).where(eq(spJobTitles.searchProfileId, profile.id))
      .orderBy(asc(spJobTitles.id)),
    loadLocations(db, profile.id),
    loadExclusions(db, profile.id),
  ]);
  return { ...profile, jobTitles: titles.map((t) => t.title), locations: profileLocations, exclusions };
}
