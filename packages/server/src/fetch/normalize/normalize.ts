import type { Employment, SourcePosting, WorkSetup } from '../sources/types.js';
import type { ResolvedLocation } from './locations.js';
import { annualize, parseSalaryText } from './salary.js';
import { htmlToText } from './text.js';
import { detectLevel, employmentFromTitle, type JobLevel, titleKey } from './title.js';
import { minYears } from './years.js';

export type JobLocation = { locationId: number; remote: boolean };

export type NormalizedJob = {
  externalId: string;
  url: string;
  title: string;
  titleKey: string;
  // Full plain-text description: scoring matches skills against it, and raw is off limits.
  summary: string;
  workSetup: WorkSetup;
  employment: Employment;
  level: JobLevel;
  minYears: number | null;
  salaryMin: number | null;
  salaryMax: number | null;
  currency: string | null;
  postedAt: Date | null;
  locations: JobLocation[];
  raw: unknown;
};

function inferWorkSetup(p: SourcePosting, resolved: ResolvedLocation[]): WorkSetup {
  if (p.workSetup !== 'unknown') return p.workSetup;
  const text = `${p.title} ${p.locationNames.join(' ')}`;
  if (/\bhybrid\b/i.test(text)) return 'hybrid';
  if (resolved.some((r) => r.remote) || /\bremote\b/i.test(p.title)) return 'remote';
  return 'unknown';
}

// One row per place; a place listed both remote and in-office counts as remote.
function jobLocations(resolved: ResolvedLocation[]): JobLocation[] {
  const byId = new Map<number, boolean>();
  for (const r of resolved) {
    if (r.locationId !== null) byId.set(r.locationId, (byId.get(r.locationId) ?? false) || r.remote);
  }
  return [...byId].map(([locationId, remote]) => ({ locationId, remote }));
}

export function normalizePosting(
  p: SourcePosting,
  resolveLocation: (raw: string) => ResolvedLocation,
): NormalizedJob {
  const title = p.title.trim().replace(/\s+/g, ' ');
  const summary = htmlToText(p.descriptionHtml);
  const resolved = p.locationNames.map(resolveLocation);
  const pay = annualize(p.pay) ?? parseSalaryText(summary);
  return {
    externalId: p.externalId,
    url: p.url,
    title,
    titleKey: titleKey(title),
    summary,
    workSetup: inferWorkSetup(p, resolved),
    employment: p.employment !== 'unknown' ? p.employment : employmentFromTitle(title),
    level: detectLevel(title),
    minYears: minYears(summary),
    salaryMin: pay?.min ?? null,
    salaryMax: pay?.max ?? null,
    currency: pay?.currency?.toUpperCase() ?? null,
    postedAt: p.postedAt,
    locations: jobLocations(resolved),
    raw: p.raw,
  };
}
