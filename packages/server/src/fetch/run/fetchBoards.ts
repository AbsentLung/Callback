import { eq } from 'drizzle-orm';
import { sourceItems, sources } from '../../db/schema/index.js';
import { normalizePosting } from '../normalize/normalize.js';
import { type BoardSaveResult, saveBoardJobs } from '../save/saveBoardJobs.js';
import { boardSources } from '../sources/index.js';
import type { BoardSource } from '../sources/types.js';
import type { FetchDeps, ResolveLocation } from './fetchCompany.js';

// Which scheduled window a moment falls in, by the local clock: "2026-12-28#2" is 12:00–18:00.
// A fixed minimum gap would skip every other run whenever a run arrives a little early.
export function windowOf(at: Date, timeZone: string, hours: number): string {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(at).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}#${Math.floor(Number(parts.hour) / hours)}`;
}

export type BoardFetchResult = BoardSaveResult & { source: string; invalid: number };

// Fetches every board-kind source that has a fetcher, each as one feed across all companies.
export async function fetchBoards(deps: FetchDeps, resolve: ResolveLocation): Promise<BoardFetchResult[]> {
  const available: Partial<Record<string, BoardSource>> = deps.boardSources ?? boardSources;
  const timeZone = deps.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const rows = await deps.db.select().from(sources).where(eq(sources.kind, 'board'));
  const results: BoardFetchResult[] = [];
  for (const row of rows) {
    const source = available[row.name];
    if (!source) continue;
    const now = (deps.now ?? (() => new Date()))();
    if (source.oncePerWindowHours && row.lastCalledAt
      && windowOf(row.lastCalledAt, timeZone, source.oncePerWindowHours) === windowOf(now, timeZone, source.oncePerWindowHours)) {
      deps.log('fetch.feedThrottled', { source: row.name, lastCalledAt: row.lastCalledAt.toISOString() });
      continue;
    }
    // Recorded before the call, so a failed call still counts toward the limit.
    await deps.db.update(sources).set({ lastCalledAt: now }).where(eq(sources.id, row.id));
    const seen = await deps.db.select({ itemId: sourceItems.itemId }).from(sourceItems).where(eq(sourceItems.sourceId, row.id));
    let feed;
    try {
      feed = await source.fetchFeed(deps.http, { seenItemIds: new Set(seen.map((s) => s.itemId)), llm: deps.llm });
    } catch (err) {
      deps.log('fetch.feedFailed', { source: row.name, error: String(err) });
      continue;
    }
    const saved = await saveBoardJobs(deps.db, {
      sourceId: row.id,
      jobs: feed.postings.map((p) => ({ ...normalizePosting(p, resolve), companyName: p.companyName })),
      fetchedAt: (deps.now ?? (() => new Date()))(),
      // An invalid posting with no readable id would look "gone", so it blocks closing.
      complete: feed.complete && feed.invalidCount === (feed.invalidIds?.length ?? 0),
      stillListed: feed.invalidIds,
      closePostedBefore: feed.closePostedBefore,
    });
    const fetchedAt = (deps.now ?? (() => new Date()))();
    // Recorded after the save, so a failed save means the items are fetched again.
    const items = (feed.itemsSeen ?? []).map((itemId) => ({ sourceId: row.id, itemId, seenAt: fetchedAt }));
    for (let i = 0; i < items.length; i += 1000) {
      await deps.db.insert(sourceItems).values(items.slice(i, i + 1000)).onConflictDoNothing();
    }
    const result = { source: row.name, invalid: feed.invalidCount, unparsed: feed.unparsed ?? 0, failed: feed.failed ?? 0,
      llmFailed: feed.llmFailed ?? 0, llmUnusable: feed.llmUnusable ?? 0, ...saved };
    deps.log('fetch.feedSaved', result);
    results.push(result);
  }
  return results;
}
