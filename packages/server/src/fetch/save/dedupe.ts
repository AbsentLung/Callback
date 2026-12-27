import { and, eq, inArray, isNull } from 'drizzle-orm';
import { jobLocations, jobs, sources } from '../../db/schema/index.js';
import type { Tx } from './saveJobs.js';

// Company career-page sources; their copy of a job is the main record (Q20).
const careerPageSources = new Set(['Greenhouse', 'Lever', 'Ashby']);

export type DedupeRow = {
  id: number;
  titleKey: string;
  sourceName: string;
  firstSeen: Date;
  locationId: number | null;
};

type Job = Omit<DedupeRow, 'locationId'> & { locationIds: Set<number> };

function primaryFirst(a: Job, b: Job): number {
  const rank = (j: Job) => (careerPageSources.has(j.sourceName) ? 0 : 1);
  return rank(a) - rank(b) || a.firstSeen.getTime() - b.firstSeen.getTime() || a.id - b.id;
}

// Groups open jobs with the same title key that share a location (directly or through a chain);
// returns each job's primary id, or null for a primary or a job with no duplicate.
// Only copies on another source are linked (Q20): two postings on one board are separate openings.
export function assignDuplicates(rows: DedupeRow[]): Map<number, number | null> {
  const byId = new Map<number, Job>();
  for (const r of rows) {
    const job = byId.get(r.id) ?? { ...r, locationIds: new Set<number>() };
    if (r.locationId !== null) job.locationIds.add(r.locationId);
    byId.set(r.id, job);
  }
  const parent = new Map([...byId.keys()].map((id) => [id, id]));
  const find = (id: number): number => (parent.get(id) === id ? id : find(parent.get(id)!));
  const firstAt = new Map<string, number>();
  for (const job of byId.values()) {
    for (const loc of job.locationIds) {
      const key = `${job.titleKey}\u0000${loc}`;
      const other = firstAt.get(key);
      if (other === undefined) firstAt.set(key, job.id);
      else parent.set(find(job.id), find(other));
    }
  }
  const groups = new Map<number, Job[]>();
  for (const job of byId.values()) groups.set(find(job.id), [...(groups.get(find(job.id)) ?? []), job]);

  const result = new Map<number, number | null>();
  for (const group of groups.values()) {
    const [primary, ...copies] = group.sort(primaryFirst);
    result.set(primary!.id, null);
    for (const c of copies) result.set(c.id, c.sourceName === primary!.sourceName ? null : primary!.id);
  }
  return result;
}

// Recomputes duplicateOf for a company's open jobs with these title keys.
export async function dedupeTitles(tx: Tx, companyId: number, titleKeys: string[]): Promise<void> {
  if (titleKeys.length === 0) return;
  const rows = await tx
    .select({
      id: jobs.id, titleKey: jobs.titleKey, sourceName: sources.name, firstSeen: jobs.firstSeen,
      locationId: jobLocations.locationId, duplicateOf: jobs.duplicateOf,
    })
    .from(jobs)
    .innerJoin(sources, eq(sources.id, jobs.sourceId))
    .leftJoin(jobLocations, eq(jobLocations.jobId, jobs.id))
    .where(and(eq(jobs.companyId, companyId), inArray(jobs.titleKey, titleKeys), isNull(jobs.closedAt)));

  const current = new Map(rows.map((r) => [r.id, r.duplicateOf]));
  const changesByTarget = new Map<number | null, number[]>();
  for (const [id, primary] of assignDuplicates(rows)) {
    if (current.get(id) !== primary) changesByTarget.set(primary, [...(changesByTarget.get(primary) ?? []), id]);
  }
  for (const [primary, ids] of changesByTarget) {
    await tx.update(jobs).set({ duplicateOf: primary }).where(inArray(jobs.id, ids));
  }
}
