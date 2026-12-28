import { describe, expect, it } from 'vitest';
import { idOf, seededLocationRows } from '../normalize/testing.js';
import { type JobForScoring, type ProfileContext, scoreJob } from './score.js';
import { createSkillMatcher } from './skills.js';

const rows = seededLocationRows();
const loc = (name: string) => idOf(rows, name);
const ancestorsOf = (id: number) => {
  const ids = new Set<number>();
  for (let r = rows.find((x) => x.id === id); r; r = rows.find((x) => x.id === r!.parentId)) ids.add(r.id);
  return ids;
};
const now = new Date('2026-12-27T12:00:00Z');

function ctx(extra: Partial<ProfileContext> = {}): ProfileContext {
  return {
    salaryFloor: 150_000,
    setupOk: { remote: true, hybrid: true, onsite: true },
    employmentOk: { fullTime: true, partTime: false, contract: false, intern: false },
    titleKeys: ['senior software engineer'],
    levels: new Set(['senior']),
    locationIds: new Set([loc('New York City')]),
    homeLocationId: null,
    excludedCompanyIds: new Set(), excludedSourceIds: new Set(), excludedCompanySizeIds: new Set(), excludedMarketIds: new Set(),
    excludedKeywords: [], excludedSkills: [],
    userSkills: new Set(['typescript', 'postgresql']),
    userYears: 8,
    ancestorsOf,
    kindOf: (id) => rows.find((r) => r.id === id)?.kind,
    skillsIn: createSkillMatcher(['TypeScript', 'PostgreSQL', 'Java']),
    now,
    ...extra,
  };
}

function job(extra: Partial<JobForScoring> = {}): JobForScoring {
  return {
    companyId: 1, sourceId: 1, companySizeId: null, marketIds: [],
    title: 'Senior Software Engineer', titleKey: 'senior software engineer',
    summary: 'TypeScript and PostgreSQL. 5+ years of experience.',
    workSetup: 'hybrid', employmentType: 'fullTime', level: 'senior', minYears: 5,
    salaryMin: 180_000, salaryMax: 220_000, currency: 'USD',
    postedAt: now, firstSeen: now,
    locations: [{ locationId: loc('Brooklyn'), remote: false }],
    ...extra,
  };
}

const reason = (j: JobForScoring, c = ctx()) => {
  const r = scoreJob(j, c);
  return r.kind === 'excluded' ? r.reason : null;
};

describe('dealbreakers', () => {
  it.each([
    ['company', job(), ctx({ excludedCompanyIds: new Set([1]) })],
    ['source', job(), ctx({ excludedSourceIds: new Set([1]) })],
    ['companySize', job({ companySizeId: 3 }), ctx({ excludedCompanySizeIds: new Set([3]) })],
    ['market', job({ marketIds: [2, 5] }), ctx({ excludedMarketIds: new Set([5]) })],
    ['workSetup', job({ workSetup: 'onsite' }), ctx({ setupOk: { remote: true, hybrid: true, onsite: false } })],
    ['employmentType', job({ employmentType: 'contract' }), ctx()],
    ['salary', job({ salaryMin: 90_000, salaryMax: 120_000 }), ctx()],
    ['keyword:clearance', job({ summary: 'Clearance required.' }), ctx({ excludedKeywords: ['clearance'] })],
    ['skill:Java', job({ summary: 'Mostly Java.' }), ctx({ excludedSkills: ['Java'] })],
    ['location', job({ locations: [{ locationId: loc('London'), remote: false }] }), ctx()],
  ])('%s', (expected, j, c) => {
    expect(reason(j, c)).toBe(expected);
  });

  it('treats an unknown employment type as full-time', () => {
    expect(reason(job({ employmentType: 'unknown' }))).toBeNull();
    const partTimeOnly = ctx({ employmentOk: { fullTime: false, partTime: true, contract: false, intern: false } });
    expect(reason(job({ employmentType: 'unknown' }), partTimeOnly)).toBe('employmentType');
  });

  it('only compares USD pay with the floor, and lets jobs with no pay through', () => {
    expect(reason(job({ salaryMin: 90_000, salaryMax: 100_000, currency: 'GBP' }))).toBeNull();
    expect(reason(job({ salaryMin: null, salaryMax: null, currency: null }))).toBeNull();
  });

  it('keeps jobs in a wider area that holds the profile place, and jobs with no known place', () => {
    expect(reason(job({ locations: [{ locationId: loc('United States'), remote: true }] }))).toBeNull();
    expect(reason(job({ locations: [{ locationId: loc('United States'), remote: false }] }))).toBeNull();
    expect(reason(job({ locations: [] }))).toBeNull();
    expect(reason(job({ locations: [{ locationId: loc('London'), remote: true }] }))).toBe('location');
  });

  it('lets a company with no known markets through', () => {
    expect(reason(job({ marketIds: [] }), ctx({ excludedMarketIds: new Set([5]) }))).toBeNull();
  });

  it('lets an unknown work setup through', () => {
    const remoteOnly = ctx({ setupOk: { remote: true, hybrid: false, onsite: false } });
    expect(reason(job({ workSetup: 'unknown' }), remoteOnly)).toBeNull();
  });
});

describe('score', () => {
  const scored = (j: JobForScoring, c = ctx()) => {
    const r = scoreJob(j, c);
    if (r.kind !== 'scored') throw new Error(`excluded: ${r.reason}`);
    return r;
  };

  it('gives a perfect match 100', () => {
    expect(scored(job()).score).toBe(100);
  });

  it('stays within 0–100 for a poor match', () => {
    const r = scored(job({
      title: 'Junior Data Analyst', titleKey: 'junior data analyst', level: 'junior',
      summary: 'Java, 15+ years of experience.', minYears: 15, postedAt: new Date('2026-10-01'),
    }));
    expect(r.parts).toEqual({ skills: 0, title: 0, level: 0, years: 0, location: 1, recency: 0 });
    expect(r.score).toBe(10);
  });

  it('scores missing data as neutral, not as a miss', () => {
    const r = scored(job({ summary: '', minYears: null, level: 'unknown', locations: [], workSetup: 'hybrid' }),
      ctx({ titleKeys: [], levels: new Set(), userYears: null }));
    expect(r.parts).toMatchObject({ skills: 0.5, title: 0.5, level: 0.5, years: 0.5, location: 0.5 });
  });

  it('gives partial credit for a level one step away and a small years gap', () => {
    const r = scored(job({ level: 'staff', minYears: 10 }));
    expect(r.parts).toMatchObject({ level: 0.5, years: 0.5 });
  });

  it('fades recency from 3 to 30 days, using firstSeen when there is no posted date', () => {
    const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);
    expect(scored(job({ postedAt: daysAgo(2) })).parts.recency).toBe(1);
    expect(scored(job({ postedAt: daysAgo(16.5) })).parts.recency).toBeCloseTo(0.5);
    expect(scored(job({ postedAt: null, firstSeen: daysAgo(40) })).parts.recency).toBe(0);
  });
});

describe('location score for vague places', () => {
  const at = (name: string, remote = false) => ({ locationId: loc(name), remote });
  const part = (locations: JobForScoring['locations'], extra: Partial<ProfileContext> = {}) => {
    const r = scoreJob(job({ locations }), ctx(extra));
    if (r.kind !== 'scored') throw new Error(`excluded: ${r.reason}`);
    return r.parts.location;
  };

  it('gives full marks to a place inside or equal to a profile place', () => {
    expect(part([at('Brooklyn')])).toBe(1);
    expect(part([at('New York City')])).toBe(1);
  });

  it('gives less the wider the job place is than the profile place', () => {
    const williamsburg = { locationIds: new Set([loc('Williamsburg')]) };
    expect(part([at('Brooklyn')], williamsburg)).toBe(0.8);
    expect(part([at('New York City')], williamsburg)).toBe(0.6);
    expect(part([at('New York City Area')])).toBe(0.4);
    expect(part([at('New York')])).toBe(0.2);
    expect(part([at('United States')])).toBe(0);
    expect(part([at('North America')])).toBe(0);
  });

  it('takes the best of several places', () => {
    expect(part([at('United States'), at('Brooklyn')])).toBe(1);
  });

  it('exempts remote work across an area that includes where the user lives', () => {
    expect(part([at('United States', true)], { homeLocationId: loc('Brooklyn') })).toBe(1);
    expect(part([at('New York', true)], { homeLocationId: loc('San Francisco') })).toBe(0.2);
    expect(part([at('United States', true)], { homeLocationId: loc('London') })).toBe(0);
    // No home set: the profile's places stand in for it.
    expect(part([at('United States', true)])).toBe(1);
    // Not remote: the user's home being inside doesn't help an on-site job somewhere in the state.
    expect(part([at('New York')], { homeLocationId: loc('Brooklyn') })).toBe(0.2);
  });
});
