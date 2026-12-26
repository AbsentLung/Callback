import type { workSetups } from '@callback/shared';
import type { JsonGetter } from './http.js';

export type WorkSetup = (typeof workSetups)[number];
export type Employment = 'fullTime' | 'partTime' | 'contract' | 'intern' | 'unknown';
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
export type SourceName = 'Greenhouse' | 'Lever' | 'Ashby';

export interface JobSource {
  name: SourceName;
  fetchBoard(http: JsonGetter, boardToken: string): Promise<BoardResult>;
}

export function parseDate(value: string | number | null | undefined): Date | null {
  if (value === null || value === undefined) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}
