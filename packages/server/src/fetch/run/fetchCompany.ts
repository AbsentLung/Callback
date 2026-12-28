import { eq } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import type { LlmProvider } from '../../llm/llm.js';
import { companyBoards, locations, sources } from '../../db/schema/index.js';
import { createLocationResolver, type ResolvedLocation } from '../normalize/locations.js';
import { normalizePosting } from '../normalize/normalize.js';
import { saveJobs, type SaveResult } from '../save/saveJobs.js';
import type { JsonGetter } from '../sources/http.js';
import { jobSources } from '../sources/index.js';
import type { BoardSource, CareerPageName, JobSource, SourcePosting } from '../sources/types.js';
import type { Log } from './log.js';

export type FetchDeps = {
  db: Db;
  http: JsonGetter;
  log: Log;
  now?: () => Date;
  // Injected in tests; default to the real sources in sources/index.ts.
  sources?: Partial<Record<string, JobSource>>;
  boardSources?: Partial<Record<string, BoardSource>>;
  // Reads Hacker News comments the rules can't; without it those wait for a later run.
  llm?: LlmProvider;
  // SCHEDULE_TZ, for once-per-window sources; defaults to the machine's zone.
  timeZone?: string;
};

export type SourceFetchResult = SaveResult & { source: string; boards: number; failed: number; invalid: number };

export type ResolveLocation = (raw: string) => ResolvedLocation;

export async function loadLocationResolver(db: Db): Promise<ResolveLocation> {
  const rows = await db
    .select({ id: locations.id, name: locations.name, kind: locations.kind, population: locations.population, parentId: locations.parentId })
    .from(locations);
  return createLocationResolver(rows);
}

async function boardsBySource(db: Db, companyId: number) {
  const rows = await db
    .select({ sourceId: companyBoards.sourceId, sourceName: sources.name, boardToken: companyBoards.boardToken })
    .from(companyBoards)
    .innerJoin(sources, eq(sources.id, companyBoards.sourceId))
    .where(eq(companyBoards.companyId, companyId));
  const bySource = new Map<number, { name: string; tokens: string[] }>();
  for (const r of rows) {
    const entry = bySource.get(r.sourceId) ?? { name: r.sourceName, tokens: [] };
    entry.tokens.push(r.boardToken);
    bySource.set(r.sourceId, entry);
  }
  return bySource;
}

// Fetches every board a company has, one source at a time, and saves each source's jobs together.
export async function fetchCompany(
  deps: FetchDeps,
  companyId: number,
  resolve: ResolveLocation,
): Promise<SourceFetchResult[]> {
  const available = deps.sources ?? jobSources;
  const results: SourceFetchResult[] = [];
  for (const [sourceId, { name, tokens }] of await boardsBySource(deps.db, companyId)) {
    const source = available[name as CareerPageName];
    if (!source) {
      deps.log('fetch.sourceSkipped', { companyId, source: name, reason: 'no fetcher for this source yet' });
      continue;
    }
    const postings: SourcePosting[] = [];
    let failed = 0;
    let invalid = 0;
    for (const token of tokens) {
      try {
        const board = await source.fetchBoard(deps.http, token);
        postings.push(...board.postings);
        invalid += board.invalidCount;
      } catch (err) {
        failed++;
        deps.log('fetch.boardFailed', { companyId, source: name, boardToken: token, error: String(err) });
      }
    }
    // A skipped invalid posting would look "gone", so it also makes the fetch incomplete.
    const complete = failed === 0 && invalid === 0;
    const saved = await saveJobs(deps.db, {
      companyId, sourceId, jobs: postings.map((p) => normalizePosting(p, resolve)),
      fetchedAt: (deps.now ?? (() => new Date()))(), complete,
    });
    const result = { source: name, boards: tokens.length, failed, invalid, ...saved };
    deps.log('fetch.sourceSaved', { companyId, ...result });
    results.push(result);
  }
  return results;
}
