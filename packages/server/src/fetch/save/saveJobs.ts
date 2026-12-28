import { and, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { jobLocations, jobs } from '../../db/schema/index.js';
import type { NormalizedJob } from '../normalize/normalize.js';
import { dedupeTitles } from './dedupe.js';

export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export type SaveInput = {
  companyId: number;
  sourceId: number;
  jobs: NormalizedJob[];
  fetchedAt: Date;
  // False when any of the company's boards on this source failed: then nothing gets closed.
  complete: boolean;
};

export type SaveResult = { inserted: number; updated: number; closed: number };

// Columns refreshed from the source on every fetch; firstSeen is set once on insert.
const refreshed = [
  'url', 'title', 'titleKey', 'summary', 'workSetup', 'employmentType', 'level', 'minYears',
  'salaryMin', 'salaryMax', 'currency', 'postedAt', 'lastSeen', 'raw',
] as const;

const fromExcluded = Object.fromEntries(refreshed.map((c) => [c, sql.raw(`excluded."${c}"`)]));

function toRow(input: SaveInput, j: NormalizedJob) {
  return {
    companyId: input.companyId,
    sourceId: input.sourceId,
    externalId: j.externalId,
    url: j.url,
    title: j.title,
    titleKey: j.titleKey,
    summary: j.summary,
    workSetup: j.workSetup,
    employmentType: j.employment,
    level: j.level,
    minYears: j.minYears,
    salaryMin: j.salaryMin,
    salaryMax: j.salaryMax,
    currency: j.currency,
    postedAt: j.postedAt,
    firstSeen: input.fetchedAt,
    lastSeen: input.fetchedAt,
    raw: j.raw,
  };
}

// Postgres caps one statement at 65,535 parameters; a job row uses 18.
const chunkSize = 500;

async function upsertJobs(tx: Tx, input: SaveInput, list: NormalizedJob[]) {
  const saved = [];
  for (let i = 0; i < list.length; i += chunkSize) {
    saved.push(...(await upsertChunk(tx, input, list.slice(i, i + chunkSize))));
  }
  return saved;
}

async function upsertChunk(tx: Tx, input: SaveInput, list: NormalizedJob[]) {
  return tx
    .insert(jobs)
    .values(list.map((j) => toRow(input, j)))
    .onConflictDoUpdate({
      target: [jobs.sourceId, jobs.externalId],
      // A job seen again is open again, even if an earlier fetch closed it.
      set: { ...fromExcluded, closedAt: null },
    })
    // xmax = 0 only on a freshly inserted row.
    .returning({ id: jobs.id, externalId: jobs.externalId, inserted: sql<boolean>`(xmax = 0)` });
}

async function replaceLocations(tx: Tx, saved: { id: number; externalId: string }[], byExternalId: Map<string, NormalizedJob>) {
  const ids = saved.map((s) => s.id);
  if (ids.length === 0) return;
  await tx.delete(jobLocations).where(inArray(jobLocations.jobId, ids));
  const rows = saved.flatMap((s) => (byExternalId.get(s.externalId)?.locations ?? []).map((l) => ({ jobId: s.id, ...l })));
  if (rows.length > 0) await tx.insert(jobLocations).values(rows);
}

async function closeMissing(tx: Tx, input: SaveInput) {
  return tx
    .update(jobs)
    .set({ closedAt: input.fetchedAt })
    .where(and(
      eq(jobs.companyId, input.companyId),
      eq(jobs.sourceId, input.sourceId),
      isNull(jobs.closedAt),
      lt(jobs.lastSeen, input.fetchedAt),
    ))
    .returning({ titleKey: jobs.titleKey });
}

// One company's jobs on one source, inside the caller's transaction.
export async function saveCompanyJobs(tx: Tx, input: SaveInput): Promise<SaveResult> {
  // The same id twice in one insert would make ON CONFLICT touch a row twice.
  const byExternalId = new Map(input.jobs.map((j) => [j.externalId, j]));
  const list = [...byExternalId.values()];
  const saved = await upsertJobs(tx, input, list);
  await replaceLocations(tx, saved, byExternalId);
  // An empty board is treated as a glitch (an empty 200), never as "every job closed".
  const closed = input.complete && list.length > 0 ? await closeMissing(tx, input) : [];
  const touchedTitles = new Set([...list.map((j) => j.titleKey), ...closed.map((c) => c.titleKey)]);
  await dedupeTitles(tx, input.companyId, [...touchedTitles]);
  const inserted = saved.filter((s) => s.inserted).length;
  return { inserted, updated: saved.length - inserted, closed: closed.length };
}

// Saves everything one company has on one source, in one transaction.
export async function saveJobs(db: Db, input: SaveInput): Promise<SaveResult> {
  return db.transaction((tx) => saveCompanyJobs(tx, input));
}
