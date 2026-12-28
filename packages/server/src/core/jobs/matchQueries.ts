import type { Match } from '@callback/shared';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import {
  companies, jobLocations, jobs, locations, matches, searchProfiles,
} from '../../db/schema/index.js';
import { notFound } from '../errors.js';
import { ancestorPaths } from './picklistRoutes.js';

export const matchColumns = {
  id: matches.id,
  score: matches.score,
  fitNote: matches.fitNote,
  vote: matches.vote,
  state: matches.state,
  jobId: jobs.id,
  title: jobs.title,
  url: jobs.url,
  workSetup: jobs.workSetup,
  salaryMin: jobs.salaryMin,
  salaryMax: jobs.salaryMax,
  currency: jobs.currency,
  firstSeen: jobs.firstSeen,
  closedAt: jobs.closedAt,
  summary: jobs.summary,
  companyId: companies.id,
  companyName: companies.name,
};


export function matchesWithJob(db: Db) {
  return db
    .select(matchColumns)
    .from(matches)
    .innerJoin(jobs, eq(jobs.id, matches.jobId))
    .innerJoin(companies, eq(companies.id, jobs.companyId))
    .innerJoin(searchProfiles, eq(searchProfiles.id, matches.searchProfileId));
}

async function locationsByJob(db: Db, jobIds: number[]) {
  const byJob = new Map<number, Match['job']['locations']>(jobIds.map((id) => [id, []]));
  if (jobIds.length === 0) return byJob;
  const rows = await db
    .select({
      jobId: jobLocations.jobId, remote: jobLocations.remote,
      id: locations.id, name: locations.name, kind: locations.kind,
    })
    .from(jobLocations)
    .innerJoin(locations, eq(locations.id, jobLocations.locationId))
    .where(inArray(jobLocations.jobId, jobIds))
    .orderBy(asc(locations.name));
  const paths = await ancestorPaths(db, [...new Set(rows.map((r) => r.id))]);
  for (const { jobId, ...loc } of rows) byJob.get(jobId)!.push({ ...loc, path: paths.get(loc.id)! });
  return byJob;
}

type MatchRow = Awaited<ReturnType<typeof matchesWithJob>>[number];

// A vote column is smallint; the check constraint keeps it to +1 / -1.
const toVote = (v: number | null) => (v === 1 || v === -1 ? v : null);

export type MatchDetail = Match & { job: { summary: string | null } };

export async function toMatches(db: Db, rows: MatchRow[]): Promise<MatchDetail[]> {
  const locs = await locationsByJob(db, rows.map((r) => r.jobId));
  return rows.map((r) => ({
    id: r.id,
    score: r.score,
    fitNote: r.fitNote,
    vote: toVote(r.vote),
    state: r.state,
    job: {
      id: r.jobId,
      title: r.title,
      url: r.url,
      workSetup: r.workSetup,
      salaryMin: r.salaryMin,
      salaryMax: r.salaryMax,
      currency: r.currency,
      firstSeen: r.firstSeen.toISOString(),
      closedAt: r.closedAt?.toISOString() ?? null,
      summary: r.summary,
      company: { id: r.companyId, name: r.companyName },
      locations: locs.get(r.jobId)!,
    },
  }));
}

// Matches belong to the user through their search profile.
export async function ownMatch(db: Db, userId: number, id: number) {
  const [row] = await matchesWithJob(db)
    .where(and(eq(matches.id, id), eq(searchProfiles.userId, userId)));
  if (!row) throw notFound('Match');
  return row;
}
