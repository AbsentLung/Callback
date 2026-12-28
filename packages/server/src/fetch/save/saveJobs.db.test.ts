import { asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resetDb } from '../../core/testApp.js';
import { createDb } from '../../db/client.js';
import { companies, jobLocations, jobs, locations, sources } from '../../db/schema/index.js';
import { testDatabaseUrl } from '../../db/testDb.js';
import type { NormalizedJob } from '../normalize/normalize.js';
import { saveJobs } from './saveJobs.js';
import { companyRow } from '../../db/companies.js';

const { db, pool } = createDb(testDatabaseUrl);
const ids = { company: 0, greenhouse: 0, lever: 0, london: 0, nyc: 0 };
const at = (h: number) => new Date(Date.UTC(2026, 11, 27, h));

function job(externalId: string, extra: Partial<NormalizedJob> = {}): NormalizedJob {
  return {
    externalId, url: `https://x.example/${externalId}`, title: 'Senior Engineer', titleKey: 'senior engineer',
    summary: '5+ years of experience', workSetup: 'hybrid', employment: 'fullTime', level: 'senior',
    minYears: 5, salaryMin: 150000, salaryMax: 180000, currency: 'USD', postedAt: at(0),
    locations: [{ locationId: ids.london, remote: false }], raw: { id: externalId }, ...extra,
  };
}

const idOf = async (table: typeof sources | typeof locations, name: string) =>
  (await db.select({ id: table.id }).from(table).where(eq(table.name, name)))[0]!.id;

const jobsBySource = async (sourceId: number) =>
  db.select().from(jobs).where(eq(jobs.sourceId, sourceId)).orderBy(asc(jobs.externalId));

describe('saveJobs', () => {
  beforeAll(async () => {
    await resetDb(db);
    ids.company = (await db.insert(companies).values(companyRow('Acme')).returning())[0]!.id;
    ids.greenhouse = await idOf(sources, 'Greenhouse');
    ids.lever = await idOf(sources, 'Lever');
    ids.london = await idOf(locations, 'London');
    ids.nyc = await idOf(locations, 'New York City');
  });
  afterAll(() => pool.end());

  const save = (sourceId: number, list: NormalizedJob[], fetchedAt: Date, complete = true) =>
    saveJobs(db, { companyId: ids.company, sourceId, jobs: list, fetchedAt, complete });

  it('inserts new jobs with their locations', async () => {
    const nycRemote = { locations: [{ locationId: ids.nyc, remote: true }], titleKey: 'designer' };
    expect(await save(ids.greenhouse, [job('a'), job('b', nycRemote), job('b', nycRemote)], at(1)))
      .toEqual({ inserted: 2, updated: 0, closed: 0 });
    const [a, b] = await jobsBySource(ids.greenhouse);
    expect(a).toMatchObject({ firstSeen: at(1), lastSeen: at(1), postedAt: at(0), employmentType: 'fullTime', closedAt: null });
    expect(await db.select().from(jobLocations).where(eq(jobLocations.jobId, b!.id)))
      .toEqual([{ jobId: b!.id, locationId: ids.nyc, remote: true }]);
  });

  it('updates jobs seen again and closes the ones that are gone', async () => {
    expect(await save(ids.greenhouse, [job('a', { title: 'Senior Engineer II' })], at(2)))
      .toEqual({ inserted: 0, updated: 1, closed: 1 });
    const [a, b] = await jobsBySource(ids.greenhouse);
    expect(a).toMatchObject({ title: 'Senior Engineer II', firstSeen: at(1), lastSeen: at(2), closedAt: null });
    expect(b!.closedAt).toEqual(at(2));
  });

  it('closes nothing when a board failed, and reopens a job that comes back', async () => {
    expect((await save(ids.greenhouse, [], at(3), false)).closed).toBe(0);
    await save(ids.greenhouse, [job('a'), job('b', { titleKey: 'designer' })], at(4));
    const [, b] = await jobsBySource(ids.greenhouse);
    expect(b).toMatchObject({ closedAt: null, lastSeen: at(4) });
  });

  it('closes nothing when a board comes back empty', async () => {
    expect(await save(ids.greenhouse, [], new Date(at(4).getTime() + 30 * 60_000))).toEqual({ inserted: 0, updated: 0, closed: 0 });
    const open = (await jobsBySource(ids.greenhouse)).filter((j) => j.closedAt === null);
    expect(open.map((j) => j.externalId)).toEqual(['a', 'b']);
  });

  it('links a copy on another source to the career-page job seen first', async () => {
    await save(ids.lever, [job('lv-1')], at(5));
    const [primary] = await jobsBySource(ids.greenhouse);
    const [copy] = await jobsBySource(ids.lever);
    expect(copy!.duplicateOf).toBe(primary!.id);
    expect(primary!.duplicateOf).toBeNull();
  });

  it('frees the copy when the primary closes', async () => {
    await save(ids.greenhouse, [job('b', { titleKey: 'designer' })], at(6));
    const [copy] = await jobsBySource(ids.lever);
    expect(copy!.duplicateOf).toBeNull();
  });
});
