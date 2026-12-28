import { and, eq, gt, inArray, isNotNull, isNull, ne, notExists, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Db } from '../../db/client.js';
import { jobs, matches, searchProfiles } from '../../db/schema/index.js';
import type { LlmProvider } from '../../llm/llm.js';
import type { Log } from '../run/log.js';
import { writeFitNotes } from './fitNotes.js';
import { visibleTo } from './visibility.js';

export type DailyPickResult = { users: number; picked: number; fitNotes: number; fitNoteFailures: number };

type Candidate = {
  matchId: number; jobId: number; userId: number; score: number; hasSalary: boolean; hasFitNote: boolean;
};

// A retry or a manual run the same morning shouldn't hand out a second batch.
const sameRunWindowMs = 12 * 3_600_000;

// New, never-picked matches on open primary jobs that the user hasn't acted on anywhere.
async function candidates(db: Db): Promise<Candidate[]> {
  const other = alias(matches, 'other');
  const otherProfile = alias(searchProfiles, 'otherProfile');
  const touchedElsewhere = db
    .select({ one: sql`1` })
    .from(other)
    .innerJoin(otherProfile, eq(otherProfile.id, other.searchProfileId))
    .where(and(
      eq(other.jobId, matches.jobId),
      eq(otherProfile.userId, searchProfiles.userId),
      or(isNotNull(other.pickedAt), ne(other.state, 'new')),
    ));
  return db
    .select({
      matchId: matches.id, jobId: matches.jobId, userId: searchProfiles.userId, score: matches.score,
      hasSalary: sql<boolean>`(${jobs.salaryMin} is not null or ${jobs.salaryMax} is not null)`,
      hasFitNote: sql<boolean>`(${matches.fitNote} is not null)`,
    })
    .from(matches)
    .innerJoin(searchProfiles, eq(searchProfiles.id, matches.searchProfileId))
    .innerJoin(jobs, eq(jobs.id, matches.jobId))
    .where(and(
      eq(matches.state, 'new'),
      isNull(matches.pickedAt),
      visibleTo(searchProfiles.userId),
      notExists(touchedElsewhere),
    ));
}

async function recentlyPickedUsers(db: Db, since: Date): Promise<Set<number>> {
  const rows = await db
    .selectDistinct({ userId: searchProfiles.userId })
    .from(matches)
    .innerJoin(searchProfiles, eq(searchProfiles.id, matches.searchProfileId))
    .where(gt(matches.pickedAt, since));
  return new Set(rows.map((r) => r.userId));
}

// Per user: one best match per job, salaried jobs first (Q24), then by score.
export function choosePicks(rows: Candidate[], perUser: number, skipUsers: Set<number>): Map<number, number[]> {
  const bestByUserJob = new Map<string, Candidate>();
  for (const r of rows) {
    if (skipUsers.has(r.userId)) continue;
    const key = `${r.userId}:${r.jobId}`;
    const best = bestByUserJob.get(key);
    if (!best || r.score > best.score || (r.score === best.score && r.matchId < best.matchId)) bestByUserJob.set(key, r);
  }
  const byUser = new Map<number, Candidate[]>();
  for (const c of bestByUserJob.values()) byUser.set(c.userId, [...(byUser.get(c.userId) ?? []), c]);
  const picks = new Map<number, number[]>();
  for (const [userId, list] of byUser) {
    list.sort((a, b) => Number(b.hasSalary) - Number(a.hasSalary) || b.score - a.score || a.matchId - b.matchId);
    picks.set(userId, list.slice(0, perUser).map((c) => c.matchId));
  }
  return picks;
}

export type DailyPickOptions = { now?: Date; perUser?: number; llm?: LlmProvider; log?: Log; fitNotesPerUser?: number };

// The `dailyPick` job (5 AM in SCHEDULE_TZ): first the LLM fit note on each user's top ~50 (Q21),
// then about 10 new picks per user, each job once. The picks are the top of the same order,
// so they already carry their notes.
export async function dailyPick(db: Db, opts: DailyPickOptions = {}): Promise<DailyPickResult> {
  const { now = new Date(), perUser = 10, fitNotesPerUser = 50, log = () => {} } = opts;
  const skip = await recentlyPickedUsers(db, new Date(now.getTime() - sameRunWindowMs));
  const rows = await candidates(db);
  let notes = { written: 0, failed: 0 };
  if (opts.llm) {
    const noted = new Set(rows.filter((r) => r.hasFitNote).map((r) => r.matchId));
    const needNote = [...choosePicks(rows, fitNotesPerUser, skip).values()].flat().filter((id) => !noted.has(id));
    notes = await writeFitNotes(db, opts.llm, log, needNote, now);
  }
  const picks = choosePicks(rows, perUser, skip);
  const matchIds = [...picks.values()].flat();
  if (matchIds.length > 0) await db.update(matches).set({ pickedAt: now }).where(inArray(matches.id, matchIds));
  return { users: picks.size, picked: matchIds.length, fitNotes: notes.written, fitNoteFailures: notes.failed };
}
