import type {
  Exclusions, NamedExclusions, SearchProfile, SearchProfileListItem, SearchProfileView,
} from '@callback/shared';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { Db } from '../../db/client.js';
import {
  companies, companySizes, locations, markets, searchProfiles, skills, sources, spExcCompanies, spExcCompanySizes, spExcKeywords, spExcMarkets,
  spExcSkills, spExcSources, spJobTitles, spLocations,
} from '../../db/schema/index.js';
import { notFound } from '../errors.js';
import { ancestorPaths } from '../jobs/picklistRoutes.js';

const toProfile = ({ userId: _userId, ...rest }: typeof searchProfiles.$inferSelect): SearchProfile =>
  rest;

export async function listProfiles(db: Db, userId: number): Promise<SearchProfileListItem[]> {
  const rows = await db
    .select()
    .from(searchProfiles)
    .where(eq(searchProfiles.userId, userId))
    .orderBy(asc(searchProfiles.id));
  return Promise.all(rows.map(async (r) => ({ ...toProfile(r), locations: await loadLocations(db, r.id) })));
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

type Named = { id: number; name: string };

async function namesOf(db: Db, table: PgTable, id: PgColumn, name: PgColumn, ids: number[]): Promise<Named[]> {
  if (ids.length === 0) return [];
  return db.select({ id, name }).from(table).where(inArray(id, ids)).orderBy(asc(name)) as Promise<Named[]>;
}

// Ids become { id, name } for display; company sizes use their label.
export async function nameExclusions(db: Db, ex: Exclusions): Promise<NamedExclusions> {
  const [c, sk, m, sz, so] = await Promise.all([
    namesOf(db, companies, companies.id, companies.name, ex.companyIds),
    namesOf(db, skills, skills.id, skills.name, ex.skillIds),
    namesOf(db, markets, markets.id, markets.name, ex.marketIds),
    namesOf(db, companySizes, companySizes.id, companySizes.label, ex.companySizeIds),
    namesOf(db, sources, sources.id, sources.name, ex.sourceIds),
  ]);
  return { keywords: ex.keywords, companies: c, skills: sk, markets: m, companySizes: sz, sources: so };
}

export async function loadDetail(db: Db, profile: SearchProfile): Promise<SearchProfileView> {
  const [titles, profileLocations, exclusions] = await Promise.all([
    db.select().from(spJobTitles).where(eq(spJobTitles.searchProfileId, profile.id))
      .orderBy(asc(spJobTitles.id)),
    loadLocations(db, profile.id),
    loadExclusions(db, profile.id).then((ex) => nameExclusions(db, ex)),
  ]);
  return { ...profile, jobTitles: titles.map((t) => t.title), locations: profileLocations, exclusions };
}
