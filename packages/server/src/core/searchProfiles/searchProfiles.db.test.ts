import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  applications, companies, jobs, locations, markets, matches, sources, users,
} from '../../db/schema/index.js';
import { buildApp } from '../app.js';
import { createTestApp, noLlm, resetDb, type TestApp } from '../testApp.js';
import { companyRow } from '../../db/companies.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
beforeEach(async () => {
  await resetDb(t.db);
  t.queue.sent.length = 0;
});
afterAll(() => t.close());

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
const call = (method: Method, url: string, payload?: object) =>
  t.app.inject({ method, url: `/api/v1${url}`, payload });

const noExclusions = {
  keywords: [], companyIds: [], skillIds: [], marketIds: [], companySizeIds: [], sourceIds: [],
};

async function createProfile(): Promise<number> {
  const res = await call('POST', '/search-profiles', { name: 'Senior SWE', salaryFloor: 180000 });
  expect(res.statusCode).toBe(201);
  return res.json().id;
}

const idOf = async (table: typeof locations | typeof markets, name: string) =>
  (await t.db.select().from(table).where(eq(table.name, name)))[0]!.id;

describe('search profiles', () => {
  it('creates with defaults, empty children, and queues a fetch for it', async () => {
    const id = await createProfile();
    const detail = (await call('GET', `/search-profiles/${id}`)).json();
    expect(detail).toMatchObject({
      name: 'Senior SWE', salaryCeiling: null, remoteOk: true, partTimeOk: false,
      jobTitles: [], locations: [], exclusions: noExclusions,
    });
    expect(t.queue.sent).toEqual([{ name: 'fetch', data: { searchProfileId: id } }]);
    expect((await call('GET', '/search-profiles')).json()).toHaveLength(1);
  });

  it('edits fields and queues a rescore, not a fetch', async () => {
    const id = await createProfile();
    t.queue.sent.length = 0;
    const res = await call('PATCH', `/search-profiles/${id}`, { onsiteOk: false, salaryCeiling: 250000 });
    expect(res.json()).toMatchObject({ onsiteOk: false, salaryCeiling: 250000 });
    expect(t.queue.sent).toEqual([{ name: 'rescore', data: { searchProfileId: id } }]);
  });

  it('replaces job titles, dropping case-insensitive duplicates', async () => {
    const id = await createProfile();
    await call('PUT', `/search-profiles/${id}/job-titles`, { titles: ['Staff Engineer', 'Old'] });
    const res = await call('PUT', `/search-profiles/${id}/job-titles`, {
      titles: ['Senior SWE', 'senior swe', 'Staff Engineer'],
    });
    expect(res.json().jobTitles).toEqual(['Senior SWE', 'Staff Engineer']);
    expect(t.queue.sent.filter((s) => s.name === 'rescore')).toHaveLength(2);
  });

  it('replaces locations with their display path and rejects unknown ids', async () => {
    const id = await createProfile();
    const brooklyn = await idOf(locations, 'Brooklyn');
    const res = await call('PUT', `/search-profiles/${id}/locations`, { locationIds: [brooklyn, brooklyn] });
    expect(res.json().locations).toEqual([
      expect.objectContaining({ id: brooklyn, kind: 'borough', path: expect.arrayContaining(['New York City']) }),
    ]);
    const bad = await call('PUT', `/search-profiles/${id}/locations`, { locationIds: [999999] });
    expect(bad.statusCode).toBe(400);
    expect((await call('GET', `/search-profiles/${id}`)).json().locations).toHaveLength(1);
  });

  it('replaces every exclusion list in one call', async () => {
    const id = await createProfile();
    const [company] = await t.db.insert(companies).values(companyRow('Crypto Co')).returning();
    const [source] = await t.db.select().from(sources).limit(1);
    const marketId = (await t.db.select().from(markets).limit(1))[0]!.id;
    const exclusions = {
      ...noExclusions, keywords: ['crypto', 'Crypto', 'web3'], companyIds: [company!.id],
      marketIds: [marketId], sourceIds: [source!.id],
    };
    const res = await call('PUT', `/search-profiles/${id}/exclusions`, exclusions);
    expect(res.json().exclusions).toEqual({ ...exclusions, keywords: ['crypto', 'web3'] });

    await call('PUT', `/search-profiles/${id}/exclusions`, noExclusions);
    expect((await call('GET', `/search-profiles/${id}`)).json().exclusions).toEqual(noExclusions);

    const bad = await call('PUT', `/search-profiles/${id}/exclusions`, { ...noExclusions, skillIds: [999999] });
    expect(bad.json()).toEqual({ error: 'Unknown skill' });
  });

  it('queues a fetch on refresh', async () => {
    const id = await createProfile();
    t.queue.sent.length = 0;
    expect((await call('POST', `/search-profiles/${id}/refresh`)).statusCode).toBe(202);
    expect(t.queue.sent).toEqual([{ name: 'fetch', data: { searchProfileId: id } }]);
  });

  it('deletes a profile, but not one with applications', async () => {
    const free = await createProfile();
    expect((await call('DELETE', `/search-profiles/${free}`)).statusCode).toBe(204);
    expect((await call('GET', `/search-profiles/${free}`)).statusCode).toBe(404);

    const used = await createProfile();
    const [company] = await t.db.insert(companies).values(companyRow('Acme')).returning();
    const [source] = await t.db.select().from(sources).limit(1);
    const [job] = await t.db.insert(jobs).values({
      companyId: company!.id, sourceId: source!.id, externalId: 'x', url: 'https://example.com/j',
      title: 'Engineer', titleKey: 'engineer', raw: {},
    }).returning();
    const [match] = await t.db.insert(matches).values({ searchProfileId: used, jobId: job!.id, score: 1 }).returning();
    await t.db.insert(applications).values({
      matchId: match!.id, mode: 'A', resumeKey: 'resumes/1/a.pdf', title: 'Engineer',
      companyName: 'Acme', url: 'https://example.com/j', workSetup: 'remote',
    });
    expect((await call('DELETE', `/search-profiles/${used}`)).statusCode).toBe(409);
  });

  it("hides other users' profiles and validates bodies", async () => {
    const id = await createProfile();
    const [other] = await t.db.insert(users).values({ email: 'o@example.com', fullName: 'O' }).returning();
    const otherApp = buildApp({ db: t.db, storage: t.storage, llm: noLlm, queue: t.queue, userId: other!.id });
    for (const [method, url] of [['GET', ''], ['PATCH', ''], ['DELETE', ''], ['POST', '/refresh']] as const) {
      const res = await otherApp.inject({ method, url: `/api/v1/search-profiles/${id}${url}`, payload: { name: 'x' } });
      expect(res.statusCode).toBe(404);
    }
    expect((await otherApp.inject({ method: 'GET', url: '/api/v1/search-profiles' })).json()).toEqual([]);
    await otherApp.close();

    expect((await call('POST', '/search-profiles', { name: 'No floor' })).statusCode).toBe(400);
    expect((await call('PATCH', `/search-profiles/${id}`, {})).statusCode).toBe(400);
  });
});
