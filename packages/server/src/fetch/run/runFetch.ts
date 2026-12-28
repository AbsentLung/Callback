import { eq, inArray } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { companyBoards, searchProfiles, userWatchCompanies } from '../../db/schema/index.js';
import type { JobQueue, QueuePayload } from '../../queue/jobQueue.js';
import { fillCompanyDetails } from '../companies/fillDetails.js';
import { fetchBoards } from './fetchBoards.js';
import { type FetchDeps, fetchCompany, loadLocationResolver } from './fetchCompany.js';

// Users whose watched companies get fetched: everyone, or the owner of one search profile.
async function usersInScope(db: Db, searchProfileId: number | undefined): Promise<number[] | null> {
  if (searchProfileId === undefined) return null;
  const [profile] = await db
    .select({ userId: searchProfiles.userId })
    .from(searchProfiles)
    .where(eq(searchProfiles.id, searchProfileId));
  return profile ? [profile.userId] : [];
}

export async function companiesToFetch(db: Db, userIds: number[] | null): Promise<number[]> {
  if (userIds?.length === 0) return [];
  const rows = await db
    .selectDistinct({ companyId: userWatchCompanies.companyId })
    .from(userWatchCompanies)
    // Only companies with at least one board can be fetched.
    .innerJoin(companyBoards, eq(companyBoards.companyId, userWatchCompanies.companyId))
    .where(userIds ? inArray(userWatchCompanies.userId, userIds) : undefined);
  return rows.map((r) => r.companyId).sort((a, b) => a - b);
}

// Board jobs can match any profile, watched companies or not, so every profile in scope is rescored.
async function profilesToRescore(db: Db, userIds: number[] | null, searchProfileId: number | undefined) {
  if (searchProfileId !== undefined) return userIds?.length ? [searchProfileId] : [];
  const rows = await db.select({ id: searchProfiles.id }).from(searchProfiles);
  return rows.map((r) => r.id).sort((a, b) => a - b);
}

// The `fetch` job: pull every watched company's boards and every job board's feed,
// then queue a rescore per affected profile.
export async function runFetch(
  deps: FetchDeps,
  queue: Pick<JobQueue, 'send'>,
  payload: QueuePayload<'fetch'>,
): Promise<void> {
  const userIds = await usersInScope(deps.db, payload.searchProfileId);
  const companyIds = await companiesToFetch(deps.db, userIds);
  deps.log('fetch.started', { searchProfileId: payload.searchProfileId ?? null, companies: companyIds.length });
  const resolve = await loadLocationResolver(deps.db);
  for (const companyId of companyIds) {
    try {
      await fetchCompany(deps, companyId, resolve);
    } catch (err) {
      // One company's save error shouldn't stop the others.
      deps.log('fetch.companyFailed', { companyId, error: String(err) });
    }
  }
  try {
    await fetchBoards(deps, resolve);
  } catch (err) {
    deps.log('fetch.boardsFailed', { error: String(err) });
  }
  // Before the rescores below, so they apply any markets or size just found.
  if (deps.llm) {
    try {
      await fillCompanyDetails(deps.db, deps.llm, deps.log, new Date());
    } catch (err) {
      deps.log('fetch.companyDetailsFailed', { error: String(err) });
    }
  }
  const profiles = await profilesToRescore(deps.db, userIds, payload.searchProfileId);
  for (const searchProfileId of profiles) await queue.send('rescore', { searchProfileId });
  deps.log('fetch.finished', { companies: companyIds.length, rescoresQueued: profiles.length });
}
