import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  companies, jobLocations, jobs, locations, matches, searchProfiles, sources, users,
} from '../../db/schema/index.js';
import { buildApp } from '../app.js';
import { createTestApp, noLlm, resetDb, type TestApp } from '../testApp.js';
import { companyRow } from '../../db/companies.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
beforeEach(() => resetDb(t.db));
afterAll(() => t.close());

const call = (method: 'GET' | 'PATCH' | 'POST', url: string, payload?: object) =>
  t.app.inject({ method, url: `/api/v1${url}`, payload });

let jobCount = 0;
async function addJob(title: string, salaryMin: number | null = null) {
  const [company] = await t.db.insert(companies).values(companyRow(`Co ${++jobCount}`)).returning();
  const [source] = await t.db.select().from(sources).limit(1);
  const [job] = await t.db.insert(jobs).values({
    companyId: company!.id, sourceId: source!.id, externalId: `e${jobCount}`,
    url: `https://example.com/${jobCount}`, title, titleKey: title.toLowerCase(),
    summary: `About ${title}`, salaryMin, raw: {},
  }).returning();
  return job!.id;
}

async function addProfile(userId = t.userId) {
  const [p] = await t.db.insert(searchProfiles).values({ userId, name: 'SWE', salaryFloor: 1 }).returning();
  return p!.id;
}

async function addMatch(searchProfileId: number, jobId: number, score: number, state: 'new' | 'applied' = 'new') {
  const [m] = await t.db.insert(matches).values({ searchProfileId, jobId, score, state }).returning();
  return m!.id;
}

type Item = { id: number; score: number; job: { title: string } };

describe('GET /search-profiles/:id/matches', () => {
  it('lists jobs with a salary first, then by score, and pages without skipping or repeating', async () => {
    const profile = await addProfile();
    const specs: [string, number | null, number][] = [
      ['No salary, top score', null, 0.9], ['Paid low', 100000, 0.1], ['Paid low twin', 120000, 0.1],
      ['Paid high', 150000, 0.7], ['No salary, low', null, 0.1], ['No salary, twin', null, 0.1],
    ];
    for (const [title, salary, score] of specs) await addMatch(profile, await addJob(title, salary), score);

    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const url: string = `/search-profiles/${profile}/matches?limit=2${cursor ? `&cursor=${cursor}` : ''}`;
      const page = (await call('GET', url)).json();
      seen.push(...page.items.map((i: Item) => i.job.title));
      cursor = page.nextCursor;
    } while (cursor);

    expect(seen).toHaveLength(6);
    expect(new Set(seen).size).toBe(6);
    expect(seen.slice(0, 3)).toEqual(['Paid high', 'Paid low twin', 'Paid low']);
    expect(seen[3]).toBe('No salary, top score');
  });

  it('filters by state, counts every state, and includes job locations with their path', async () => {
    const profile = await addProfile();
    const jobId = await addJob('Engineer', 100000);
    const [brooklyn] = await t.db.select().from(locations).where(eq(locations.name, 'Brooklyn'));
    await t.db.insert(jobLocations).values({ jobId, locationId: brooklyn!.id, remote: false });
    await addMatch(profile, jobId, 0.5);
    await addMatch(profile, await addJob('Done'), 0.4, 'applied');

    const page = (await call('GET', `/search-profiles/${profile}/matches?state=new`)).json();
    expect(page.counts).toEqual({ new: 1, saved: 0, skipped: 0, applied: 1 });
    expect(page.items).toHaveLength(1);
    expect(page.items[0].job).not.toHaveProperty('summary');
    expect(page.items[0].job.locations).toEqual([
      expect.objectContaining({ name: 'Brooklyn', remote: false, path: expect.arrayContaining(['New York City']) }),
    ]);
    expect(page.items[0].job.company.name).toMatch(/^Co /);
  });

  it('rejects a bad cursor and hides other users’ profiles', async () => {
    const profile = await addProfile();
    expect((await call('GET', `/search-profiles/${profile}/matches?cursor=nope`)).statusCode).toBe(400);
    const [other] = await t.db.insert(users).values({ email: 'o@example.com', fullName: 'O' }).returning();
    const theirs = await addProfile(other!.id);
    expect((await call('GET', `/search-profiles/${theirs}/matches`)).statusCode).toBe(404);
  });
});

describe('/matches/:id', () => {
  it('returns detail with the job summary, and 404s for another user’s match', async () => {
    const id = await addMatch(await addProfile(), await addJob('Engineer'), 0.5);
    expect((await call('GET', `/matches/${id}`)).json().job.summary).toBe('About Engineer');

    const [other] = await t.db.insert(users).values({ email: 'o@example.com', fullName: 'O' }).returning();
    const otherApp = buildApp({ db: t.db, storage: t.storage, llm: noLlm, queue: t.queue, userId: other!.id });
    expect((await otherApp.inject({ method: 'GET', url: `/api/v1/matches/${id}` })).statusCode).toBe(404);
    await otherApp.close();
  });

  it('votes, clears the vote, and sets saved or skipped', async () => {
    const id = await addMatch(await addProfile(), await addJob('Engineer'), 0.5);
    expect((await call('PATCH', `/matches/${id}`, { vote: -1 })).json()).toMatchObject({ vote: -1, state: 'new' });
    expect((await call('PATCH', `/matches/${id}`, { vote: null, state: 'saved' })).json()).toMatchObject({
      vote: null, state: 'saved',
    });
    expect((await call('PATCH', `/matches/${id}`, { state: 'applied' })).statusCode).toBe(400);
    expect((await call('PATCH', `/matches/${id}`, { reason: 'crypto' })).statusCode).toBe(400);
  });

  it('won’t change the state of an applied match, but still takes a vote', async () => {
    const id = await addMatch(await addProfile(), await addJob('Engineer'), 0.5, 'applied');
    expect((await call('PATCH', `/matches/${id}`, { state: 'skipped' })).statusCode).toBe(409);
    expect((await call('PATCH', `/matches/${id}`, { vote: 1 })).json().vote).toBe(1);
  });
});

describe('POST /matches/:id/not-interested', () => {
  it('skips the job in all of your profiles, but not applied ones or other users’', async () => {
    const jobId = await addJob('Engineer');
    const a = await addMatch(await addProfile(), jobId, 0.5);
    const b = await addMatch(await addProfile(), jobId, 0.6);
    const applied = await addMatch(await addProfile(), jobId, 0.7, 'applied');
    const [other] = await t.db.insert(users).values({ email: 'o@example.com', fullName: 'O' }).returning();
    const theirs = await addMatch(await addProfile(other!.id), jobId, 0.5);

    expect((await call('POST', `/matches/${a}/not-interested`)).statusCode).toBe(204);
    const stateOf = async (id: number) =>
      (await t.db.select().from(matches).where(eq(matches.id, id)))[0]!.state;
    expect(await stateOf(a)).toBe('skipped');
    expect(await stateOf(b)).toBe('skipped');
    expect(await stateOf(applied)).toBe('applied');
    expect(await stateOf(theirs)).toBe('new');
  });
});
