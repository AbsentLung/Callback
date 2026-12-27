import { eq, inArray } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import {
  companies, jobLocations, jobs, locations, matches, searchProfiles, skills, spJobTitles, userSkills,
  userWorkHistory,
} from '../../db/schema/index.js';
import type { LlmProvider } from '../../llm/llm.js';
import type { Log } from '../run/log.js';
import { yearsOfExperience } from './experience.js';
import { type FitNoteFacts, writeFitNote } from './fitNote.js';

const groupBy = <T, K>(rows: T[], key: (r: T) => K) => {
  const map = new Map<K, T[]>();
  for (const r of rows) map.set(key(r), [...(map.get(key(r)) ?? []), r]);
  return map;
};

function payText(min: number | null, max: number | null, currency: string | null): string | null {
  if (min === null && max === null) return null;
  const fmt = (n: number | null) => (n === null ? '?' : n.toLocaleString('en-US'));
  return `${currency ?? 'USD'} ${fmt(min)}–${fmt(max)} a year`;
}

async function loadFacts(db: Db, matchIds: number[], now: Date): Promise<Map<number, FitNoteFacts>> {
  const rows = await db
    .select({
      matchId: matches.id, profileId: searchProfiles.id, userId: searchProfiles.userId, profile: searchProfiles,
      jobId: jobs.id, job: jobs, companyName: companies.name,
    })
    .from(matches)
    .innerJoin(searchProfiles, eq(searchProfiles.id, matches.searchProfileId))
    .innerJoin(jobs, eq(jobs.id, matches.jobId))
    .innerJoin(companies, eq(companies.id, jobs.companyId))
    .where(inArray(matches.id, matchIds));
  const profileIds = [...new Set(rows.map((r) => r.profileId))];
  const userIds = [...new Set(rows.map((r) => r.userId))];
  const [titles, places, mySkills, history] = await Promise.all([
    db.select().from(spJobTitles).where(inArray(spJobTitles.searchProfileId, profileIds)),
    db.select({ jobId: jobLocations.jobId, name: locations.name, remote: jobLocations.remote })
      .from(jobLocations).innerJoin(locations, eq(locations.id, jobLocations.locationId))
      .where(inArray(jobLocations.jobId, rows.map((r) => r.jobId))),
    db.select({ userId: userSkills.userId, name: skills.name })
      .from(userSkills).innerJoin(skills, eq(skills.id, userSkills.skillId)).where(inArray(userSkills.userId, userIds)),
    db.select().from(userWorkHistory).where(inArray(userWorkHistory.userId, userIds)),
  ]);
  const [titlesBy, placesBy, skillsBy, historyBy] = [
    groupBy(titles, (t) => t.searchProfileId), groupBy(places, (p) => p.jobId),
    groupBy(mySkills, (s) => s.userId), groupBy(history, (h) => h.userId),
  ];
  return new Map(rows.map((r) => {
    const p = r.profile;
    const setups = [p.remoteOk && 'remote', p.hybridOk && 'hybrid', p.onsiteOk && 'onsite'].filter((s): s is string => !!s);
    return [r.matchId, {
      profileName: p.name,
      wantedTitles: (titlesBy.get(r.profileId) ?? []).map((t) => t.title),
      salaryFloor: p.salaryFloor,
      setups,
      userYears: yearsOfExperience(historyBy.get(r.userId) ?? [], now),
      userSkills: (skillsBy.get(r.userId) ?? []).map((s) => s.name),
      jobTitle: r.job.title,
      companyName: r.companyName,
      level: r.job.level,
      minYears: r.job.minYears,
      pay: payText(r.job.salaryMin, r.job.salaryMax, r.job.currency),
      workSetup: r.job.workSetup,
      places: (placesBy.get(r.jobId) ?? []).map((pl) => (pl.remote ? `${pl.name} (remote)` : pl.name)),
      description: r.job.summary ?? '',
    }];
  }));
}

export type FitNotesResult = { written: number; failed: number };

// One LLM call per match, one at a time: the local model can't run them in parallel anyway.
export async function writeFitNotes(db: Db, llm: LlmProvider, log: Log, matchIds: number[], now: Date): Promise<FitNotesResult> {
  if (matchIds.length === 0) return { written: 0, failed: 0 };
  const facts = await loadFacts(db, matchIds, now);
  let written = 0;
  let failed = 0;
  for (const [matchId, f] of facts) {
    const note = await writeFitNote(llm, f).catch((err: unknown) => {
      log('fitNote.llmFailed', { matchId, error: String(err) });
      return null;
    });
    if (note === null) {
      failed++;
      continue;
    }
    await db.update(matches).set({ fitNote: note }).where(eq(matches.id, matchId));
    written++;
  }
  return { written, failed };
}
