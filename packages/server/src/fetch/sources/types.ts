import type { LlmProvider } from '../../llm/llm.js';
import type { employmentTypes, workSetups } from '@callback/shared';
import type { JsonGetter } from './http.js';

export type WorkSetup = (typeof workSetups)[number];
export type Employment = (typeof employmentTypes)[number];
export type PayInterval = 'year' | 'month' | 'week' | 'day' | 'hour';

export type PostedPay = {
  min: number | null;
  max: number | null;
  currency: string | null;
  interval: PayInterval;
};

// One posting as a source gave it, mapped to common field names but not yet normalized.
export type SourcePosting = {
  externalId: string;
  url: string;
  title: string;
  descriptionHtml: string;
  locationNames: string[];
  workSetup: WorkSetup;
  employment: Employment;
  // Only structured pay from the source; pay written in the description is parsed later.
  pay: PostedPay | null;
  postedAt: Date | null;
  raw: unknown;
};

export type BoardResult = {
  postings: SourcePosting[];
  // Postings that failed validation; the rest of the board is still used.
  invalidCount: number;
};

// Names match the seeded `sources` rows.
export type SourceName =
  | 'Greenhouse'
  | 'Lever'
  | 'Ashby'
  | 'Hacker News'
  | 'Remotive';
// Off until there's an API or permission; see each file in this folder for how to turn it on.
// | 'HiringCafe'
// | 'LinkedIn'
// | 'Indeed'

// One company's own ATS board, fetched per board token (sources.kind = careerPage).
export type CareerPageName = Extract<SourceName, 'Greenhouse' | 'Lever' | 'Ashby'>;
// A job board listing many companies, fetched as one feed (sources.kind = board).
export type BoardName = Exclude<SourceName, CareerPageName>;

export interface JobSource {
  name: CareerPageName;
  fetchBoard(http: JsonGetter, boardToken: string): Promise<BoardResult>;
}

// A board names the company on each posting, since the feed mixes many.
export type BoardPosting = SourcePosting & { companyName: string };

export type FeedResult = {
  postings: BoardPosting[];
  invalidCount: number;
  // True only when this is the board's whole current list, so missing jobs can close.
  complete: boolean;
  // Open jobs on this source posted before this close (Hacker News: when the current thread began).
  closePostedBefore?: Date;
  // Items fully handled this run, so later runs skip them (see source_items).
  itemsSeen?: string[];
  // Items that held no job in a shape the rules read; they're tried again next run.
  unparsed?: number;
  // Items whose request failed; skipped this run and tried again next run.
  failed?: number;
  // LLM calls that failed (retried next run) and replies it couldn't use (marked handled).
  llmFailed?: number;
  llmUnusable?: number;
  // Ids of invalid postings that could still be read: those jobs are still listed, so they
  // don't block closing the rest (Joey, 2026-12-28). Only an unreadable id blocks it.
  invalidIds?: string[];
};

// llm: for sources whose items need reading (Hacker News comments the rules can't parse).
export type FeedContext = { seenItemIds: ReadonlySet<string>; llm?: LlmProvider };

export interface BoardSource {
  name: BoardName;
  // At most one call per window of this many hours, aligned to midnight in SCHEDULE_TZ like the
  // fetch schedule (6: the 00:00, 06:00, 12:00 and 18:00 windows). Manual refreshes count too.
  oncePerWindowHours?: number;
  fetchFeed(http: JsonGetter, ctx: FeedContext): Promise<FeedResult>;
}

export function parseDate(value: string | number | null | undefined): Date | null {
  if (value === null || value === undefined) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}
