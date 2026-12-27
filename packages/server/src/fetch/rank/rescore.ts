import { and, eq, inArray, isNull, ne, notExists, notInArray, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { applications, jobs, matches, searchProfiles } from '../../db/schema/index.js';
import type { Tx } from '../save/saveJobs.js';
import { loadScoringInput } from './loadContext.js';
import { scoreJob } from './score.js';

export type RescoreResult = { scored: number; excluded: number; created: number; removed: number };

// Jobs this user marked "not interested" on another profile: new matches for them start skipped.
async function skippedElsewhere(tx: Tx, userId: number, searchProfileId: number): Promise<Set<number>> {
  const rows = await tx
    .select({ jobId: matches.jobId })
    .from(matches)
    .innerJoin(searchProfiles, eq(searchProfiles.id, matches.searchProfileId))
    .where(and(eq(searchProfiles.userId, userId), ne(matches.searchProfileId, searchProfileId), eq(matches.state, 'skipped')));
  return new Set(rows.map((r) => r.jobId));
}

const chunkSize = 1000;

async function upsertScores(tx: Tx, searchProfileId: number, scores: { jobId: number; score: number }[], skipped: Set<number>) {
  let created = 0;
  for (let i = 0; i < scores.length; i += chunkSize) {
    const rows = scores.slice(i, i + chunkSize).map((s) => ({
      searchProfileId, jobId: s.jobId, score: s.score, state: skipped.has(s.jobId) ? 'skipped' as const : 'new' as const,
    }));
    const saved = await tx
      .insert(matches)
      .values(rows)
      // Only the score changes on a rescore: state, vote, fitNote and pickedAt are the user's or later steps'.
      .onConflictDoUpdate({ target: [matches.searchProfileId, matches.jobId], set: { score: sql`excluded."score"` } })
      .returning({ inserted: sql<boolean>`(xmax = 0)` });
    created += saved.filter((s) => s.inserted).length;
  }
  return created;
}

// Untouched matches (still new, no vote, never picked, no application) whose open job no longer
// passes: a dealbreaker, a job that became a duplicate, or a company that left the watch list.
// Closed jobs keep theirs. Applications reference matches with RESTRICT, so those must stay.
async function removeStale(tx: Tx, searchProfileId: number, keepJobIds: number[]) {
  const openJobs = tx.select({ id: jobs.id }).from(jobs).where(isNull(jobs.closedAt));
  const removed = await tx
    .delete(matches)
    .where(and(
      eq(matches.searchProfileId, searchProfileId),
      eq(matches.state, 'new'),
      isNull(matches.vote),
      isNull(matches.pickedAt),
      notExists(tx.select({ one: sql`1` }).from(applications).where(eq(applications.matchId, matches.id))),
      inArray(matches.jobId, openJobs),
      keepJobIds.length ? notInArray(matches.jobId, keepJobIds) : undefined,
    ))
    .returning({ id: matches.id });
  return removed.length;
}

// The `rescore` job: score the profile's candidate jobs and bring its matches in line.
export async function rescoreProfile(db: Db, searchProfileId: number, now = new Date()): Promise<RescoreResult | null> {
  const input = await loadScoringInput(db, searchProfileId, now);
  if (!input) return null;
  const scores: { jobId: number; score: number }[] = [];
  let excluded = 0;
  for (const job of input.jobs) {
    const result = scoreJob(job, input.ctx);
    if (result.kind === 'scored') scores.push({ jobId: job.id, score: result.score });
    else excluded++;
  }
  return db.transaction(async (tx) => {
    const skipped = await skippedElsewhere(tx, input.userId, searchProfileId);
    const created = await upsertScores(tx, searchProfileId, scores, skipped);
    const removed = await removeStale(tx, searchProfileId, scores.map((s) => s.jobId));
    return { scored: scores.length, excluded, created, removed };
  });
}
