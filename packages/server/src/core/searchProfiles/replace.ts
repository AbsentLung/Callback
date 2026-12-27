import type { Exclusions } from '@callback/shared';
import { eq, inArray } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { Db } from '../../db/client.js';
import {
  companies, companySizes, locations, markets, skills, sources, spExcCompanies,
  spExcCompanySizes, spExcKeywords, spExcMarkets, spExcSkills, spExcSources, spJobTitles,
  spLocations,
} from '../../db/schema/index.js';
import { HttpError } from '../errors.js';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export const uniqueIds = (ids: number[]) => [...new Set(ids)];

// "Senior SWE" and "senior swe" are the same title; keep the first spelling.
export function uniqueText(values: string[]): string[] {
  const seen = new Set<string>();
  return values.filter((v) => {
    const key = v.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// Check up front so a bad id is a clear 400, not a foreign-key failure.
async function assertAllExist(db: Db, table: PgTable, idColumn: PgColumn, ids: number[], what: string) {
  if (ids.length === 0) return;
  const found = await db.$count(table, inArray(idColumn, ids));
  if (found !== ids.length) throw new HttpError(400, `Unknown ${what}`);
}

export async function replaceJobTitles(db: Db, profileId: number, titles: string[]) {
  await db.transaction(async (tx) => {
    await tx.delete(spJobTitles).where(eq(spJobTitles.searchProfileId, profileId));
    const rows = uniqueText(titles).map((title) => ({ searchProfileId: profileId, title }));
    if (rows.length) await tx.insert(spJobTitles).values(rows);
  });
}

export async function replaceLocations(db: Db, profileId: number, locationIds: number[]) {
  const ids = uniqueIds(locationIds);
  await assertAllExist(db, locations, locations.id, ids, 'location');
  await db.transaction(async (tx) => {
    await tx.delete(spLocations).where(eq(spLocations.searchProfileId, profileId));
    if (ids.length) {
      await tx.insert(spLocations).values(ids.map((locationId) => ({ searchProfileId: profileId, locationId })));
    }
  });
}

async function insertIds<T extends PgTable>(tx: Tx, table: T, rows: T['$inferInsert'][]) {
  if (rows.length) await tx.insert(table).values(rows);
}

export async function replaceExclusions(db: Db, profileId: number, input: Exclusions) {
  const ex = {
    keywords: uniqueText(input.keywords),
    companyIds: uniqueIds(input.companyIds),
    skillIds: uniqueIds(input.skillIds),
    marketIds: uniqueIds(input.marketIds),
    companySizeIds: uniqueIds(input.companySizeIds),
    sourceIds: uniqueIds(input.sourceIds),
  };
  await assertAllExist(db, companies, companies.id, ex.companyIds, 'company');
  await assertAllExist(db, skills, skills.id, ex.skillIds, 'skill');
  await assertAllExist(db, markets, markets.id, ex.marketIds, 'market');
  await assertAllExist(db, companySizes, companySizes.id, ex.companySizeIds, 'company size');
  await assertAllExist(db, sources, sources.id, ex.sourceIds, 'source');

  const searchProfileId = profileId;
  await db.transaction(async (tx) => {
    const tables = [
      spExcKeywords, spExcCompanies, spExcSkills, spExcMarkets, spExcCompanySizes, spExcSources,
    ];
    for (const table of tables) await tx.delete(table).where(eq(table.searchProfileId, profileId));
    await insertIds(tx, spExcKeywords, ex.keywords.map((keyword) => ({ searchProfileId, keyword })));
    await insertIds(tx, spExcCompanies, ex.companyIds.map((companyId) => ({ searchProfileId, companyId })));
    await insertIds(tx, spExcSkills, ex.skillIds.map((skillId) => ({ searchProfileId, skillId })));
    await insertIds(tx, spExcMarkets, ex.marketIds.map((marketId) => ({ searchProfileId, marketId })));
    await insertIds(
      tx, spExcCompanySizes, ex.companySizeIds.map((companySizeId) => ({ searchProfileId, companySizeId })),
    );
    await insertIds(tx, spExcSources, ex.sourceIds.map((sourceId) => ({ searchProfileId, sourceId })));
  });
}
