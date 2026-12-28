import type { employmentTypes, jobLevels, locationKinds, workSetups } from '@callback/shared';
import type { SkillMatcher } from './skills.js';
import { mentions } from './skills.js';

type WorkSetup = (typeof workSetups)[number];
type EmploymentType = (typeof employmentTypes)[number];
type JobLevel = (typeof jobLevels)[number];
type LocationKind = (typeof locationKinds)[number];

export type ProfileContext = {
  salaryFloor: number;
  setupOk: Record<Exclude<WorkSetup, 'unknown'>, boolean>;
  employmentOk: Record<Exclude<EmploymentType, 'unknown'>, boolean>;
  titleKeys: string[];
  levels: Set<JobLevel>;
  locationIds: Set<number>;
  homeLocationId: number | null;
  excludedCompanyIds: Set<number>;
  excludedSourceIds: Set<number>;
  excludedCompanySizeIds: Set<number>;
  excludedMarketIds: Set<number>;
  excludedKeywords: string[];
  excludedSkills: string[];
  userSkills: Set<string>;
  userYears: number | null;
  // Every ancestor of a location, itself included.
  ancestorsOf: (locationId: number) => Set<number>;
  kindOf: (locationId: number) => LocationKind | undefined;
  skillsIn: SkillMatcher;
  now: Date;
};

export type JobForScoring = {
  companyId: number;
  sourceId: number;
  companySizeId: number | null;
  // The company's markets; empty until known, and an unknown market never excludes a job.
  marketIds: number[];
  title: string;
  titleKey: string;
  summary: string;
  workSetup: WorkSetup;
  employmentType: EmploymentType;
  level: JobLevel;
  minYears: number | null;
  salaryMin: number | null;
  salaryMax: number | null;
  currency: string | null;
  postedAt: Date | null;
  firstSeen: Date;
  locations: { locationId: number; remote: boolean }[];
};

export type ScoreResult =
  | { kind: 'excluded'; reason: string }
  | { kind: 'scored'; score: number; parts: Record<keyof typeof weights, number> };

// Q21's rules score; parts are 0–1 and the total is 0–100.
export const weights = { skills: 35, title: 20, level: 15, years: 10, location: 10, recency: 10 } as const;
// Used when the job or profile doesn't say, so missing data neither helps nor sinks a job.
const neutral = 0.5;

// Only USD is compared with the floor: there's no currency conversion yet.
function belowFloor(job: JobForScoring, floor: number): boolean {
  const top = job.salaryMax ?? job.salaryMin;
  return top !== null && (job.currency ?? 'USD') === 'USD' && top < floor;
}

// A job's place matches when it sits inside a profile place (Brooklyn in New York City), or is a
// wider area that contains one (a job listed as "United States", or remote from it, can be in NYC).
// null when either side has no places, so unresolved locations never exclude a job.
function placeMatches(job: JobForScoring, ctx: ProfileContext): boolean | null {
  if (ctx.locationIds.size === 0 || job.locations.length === 0) return null;
  const profileAncestors = new Set([...ctx.locationIds].flatMap((id) => [...ctx.ancestorsOf(id)]));
  return job.locations.some((l) =>
    profileAncestors.has(l.locationId) || [...ctx.ancestorsOf(l.locationId)].some((a) => ctx.locationIds.has(a)));
}

export function dealbreaker(job: JobForScoring, ctx: ProfileContext): string | null {
  const text = `${job.title}\n${job.summary}`;
  if (ctx.excludedCompanyIds.has(job.companyId)) return 'company';
  if (ctx.excludedSourceIds.has(job.sourceId)) return 'source';
  if (job.companySizeId !== null && ctx.excludedCompanySizeIds.has(job.companySizeId)) return 'companySize';
  if (job.marketIds.some((m) => ctx.excludedMarketIds.has(m))) return 'market';
  if (job.workSetup !== 'unknown' && !ctx.setupOk[job.workSetup]) return 'workSetup';
  // Most postings never say; full-time is the default (review).
  const employment = job.employmentType === 'unknown' ? 'fullTime' : job.employmentType;
  if (!ctx.employmentOk[employment]) return 'employmentType';
  if (belowFloor(job, ctx.salaryFloor)) return 'salary';
  const keyword = ctx.excludedKeywords.find((k) => mentions(text, k));
  if (keyword) return `keyword:${keyword}`;
  const skill = ctx.excludedSkills.find((s) => mentions(text, s));
  if (skill) return `skill:${skill}`;
  if (placeMatches(job, ctx) === false) return 'location';
  return null;
}

function skillsPart(job: JobForScoring, ctx: ProfileContext): number {
  const wanted = ctx.skillsIn(`${job.title}\n${job.summary}`);
  if (wanted.size === 0) return neutral;
  return [...wanted].filter((s) => ctx.userSkills.has(s)).length / wanted.size;
}

function titlePart(job: JobForScoring, ctx: ProfileContext): number {
  if (ctx.titleKeys.length === 0) return neutral;
  const jobWords = new Set(job.titleKey.split(' '));
  return Math.max(...ctx.titleKeys.map((key) => {
    const words = key.split(' ').filter(Boolean);
    return words.length ? words.filter((w) => jobWords.has(w)).length / words.length : 0;
  }));
}

const ladder: JobLevel[] = ['intern', 'junior', 'mid', 'senior', 'staff', 'principal'];

function levelPart(job: JobForScoring, ctx: ProfileContext): number {
  if (job.level === 'unknown' || ctx.levels.size === 0) return neutral;
  if (ctx.levels.has(job.level)) return 1;
  const at = ladder.indexOf(job.level);
  const near = [...ctx.levels].some((l) => at >= 0 && Math.abs(ladder.indexOf(l) - at) === 1);
  return near ? 0.5 : 0;
}

function yearsPart(job: JobForScoring, ctx: ProfileContext): number {
  if (job.minYears === null || ctx.userYears === null) return neutral;
  const short = job.minYears - ctx.userYears;
  return short <= 0 ? 1 : short <= 2 ? 0.5 : 0;
}

// A job place wider than the profile's might not be near it ("United States" for a NYC profile),
// so it earns less the wider it is. Relative to the profile, not absolute size (Joey, PR 6).
const widerCredit: Partial<Record<LocationKind, number>> = { borough: 0.8, city: 0.6, metro: 0.4, state: 0.2 };

// The user's own area: their home, or the profile's places when no home is set.
const userPlaces = (ctx: ProfileContext) => (ctx.homeLocationId !== null ? new Set([ctx.homeLocationId]) : ctx.locationIds);

function placeCredit(place: JobForScoring['locations'][number], ctx: ProfileContext, profileAncestors: Set<number>): number {
  if ([...ctx.ancestorsOf(place.locationId)].some((a) => ctx.locationIds.has(a))) return 1;
  if (!profileAncestors.has(place.locationId)) return 0;
  // Remote work open across an area the user lives in is as good as a job next door.
  if (place.remote && [...userPlaces(ctx)].some((u) => ctx.ancestorsOf(u).has(place.locationId))) return 1;
  return widerCredit[ctx.kindOf(place.locationId) ?? 'region'] ?? 0;
}

// Remote with no known place stays neutral: "Remote, Japan" may simply not be in the tree yet.
function locationPart(job: JobForScoring, ctx: ProfileContext): number {
  if (placeMatches(job, ctx) === null) return neutral;
  const profileAncestors = new Set([...ctx.locationIds].flatMap((id) => [...ctx.ancestorsOf(id)]));
  return Math.max(...job.locations.map((l) => placeCredit(l, ctx, profileAncestors)));
}

// Full marks for 3 days, then down to nothing at 30 days old.
function recencyPart(job: JobForScoring, ctx: ProfileContext): number {
  const ageDays = (ctx.now.getTime() - (job.postedAt ?? job.firstSeen).getTime()) / 86_400_000;
  return Math.min(1, Math.max(0, (30 - ageDays) / 27));
}

export function scoreJob(job: JobForScoring, ctx: ProfileContext): ScoreResult {
  const reason = dealbreaker(job, ctx);
  if (reason) return { kind: 'excluded', reason };
  const parts = {
    skills: skillsPart(job, ctx),
    title: titlePart(job, ctx),
    level: levelPart(job, ctx),
    years: yearsPart(job, ctx),
    location: locationPart(job, ctx),
    recency: recencyPart(job, ctx),
  };
  const total = (Object.keys(weights) as (keyof typeof weights)[]).reduce((sum, k) => sum + weights[k] * parts[k], 0);
  return { kind: 'scored', score: Math.round(total * 10) / 10, parts };
}
