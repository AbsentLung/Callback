import { eq } from 'drizzle-orm';
import { sources } from '../../db/schema/index.js';
import { normalizePosting } from '../normalize/normalize.js';
import { type BoardSaveResult, saveBoardJobs } from '../save/saveBoardJobs.js';
import { boardSources } from '../sources/index.js';
import type { BoardSource } from '../sources/types.js';
import type { FetchDeps, ResolveLocation } from './fetchCompany.js';

export type BoardFetchResult = BoardSaveResult & { source: string; invalid: number };

// Fetches every board-kind source that has a fetcher, each as one feed across all companies.
export async function fetchBoards(deps: FetchDeps, resolve: ResolveLocation): Promise<BoardFetchResult[]> {
  const available: Partial<Record<string, BoardSource>> = deps.boardSources ?? boardSources;
  const rows = await deps.db.select().from(sources).where(eq(sources.kind, 'board'));
  const results: BoardFetchResult[] = [];
  for (const row of rows) {
    const source = available[row.name];
    if (!source) continue;
    let feed;
    try {
      feed = await source.fetchFeed(deps.http);
    } catch (err) {
      deps.log('fetch.feedFailed', { source: row.name, error: String(err) });
      continue;
    }
    const saved = await saveBoardJobs(deps.db, {
      sourceId: row.id,
      jobs: feed.postings.map((p) => ({ ...normalizePosting(p, resolve), companyName: p.companyName })),
      fetchedAt: (deps.now ?? (() => new Date()))(),
      // A skipped invalid posting would look "gone", so it also blocks closing.
      complete: feed.complete && feed.invalidCount === 0,
    });
    const result = { source: row.name, invalid: feed.invalidCount, ...saved };
    deps.log('fetch.feedSaved', result);
    results.push(result);
  }
  return results;
}
