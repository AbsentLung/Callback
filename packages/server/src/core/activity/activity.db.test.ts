import { activityPageSchema } from '@callback/shared';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { recordActivity } from '../../db/activity.js';
import { companyRow } from '../../db/companies.js';
import {
  applications, companies, jobs, matches, searchProfiles, sources, userActivity, users,
} from '../../db/schema/index.js';
import { createTestApp, resetDb, type TestApp } from '../testApp.js';

let t: TestApp;
let profileId: number;
let jobId: number;
let sourceId: number;
let applicationId: number;
const failures: unknown[] = [];
const onError = (err: unknown) => void failures.push(err);

beforeAll(async () => {
  t = await createTestApp();
});
beforeEach(async () => {
  await resetDb(t.db);
  failures.length = 0;
  const [p] = await t.db.insert(searchProfiles).values({ userId: t.userId, name: 'Backend', salaryFloor: 1 }).returning();
  const [c] = await t.db.insert(companies).values(companyRow('Acme')).returning();
  const [s] = await t.db.select().from(sources).limit(1);
  const [j] = await t.db.insert(jobs).values({
    companyId: c!.id, sourceId: s!.id, externalId: 'e', url: 'https://x', title: 'Engineer', titleKey: 'engineer', raw: {},
  }).returning();
  const [m] = await t.db.insert(matches).values({ searchProfileId: p!.id, jobId: j!.id, score: 1 }).returning();
  const [a] = await t.db.insert(applications).values({
    matchId: m!.id, mode: 'A', resumeKey: 'r', title: 'Engineer (snapshot)', companyName: 'Acme Inc', url: 'https://x',
    workSetup: 'remote',
  }).returning();
  [profileId, jobId, sourceId, applicationId] = [p!.id, j!.id, s!.id, a!.id];
});
afterAll(() => t.close());

const list = async (query = '') => {
  const res = await t.app.inject({ method: 'GET', url: `/api/v1/activity${query}` });
  expect(res.statusCode).toBe(200);
  return activityPageSchema.parse(res.json());
};

describe('recordActivity', () => {
  it('writes one row or many', async () => {
    await recordActivity(t.db, { userId: t.userId, kind: 'fetchRun', message: 'Fetched 12 jobs', count: 12, sourceId }, onError);
    await recordActivity(t.db, [
      { userId: t.userId, kind: 'skipped', message: 'Left out by dealbreakers', count: 40, searchProfileId: profileId },
      { userId: t.userId, kind: 'rescore', message: 'Rescored', count: 52, searchProfileId: profileId },
    ], onError);
    await recordActivity(t.db, [], onError);
    expect(await t.db.select().from(userActivity)).toHaveLength(3);
    expect(failures).toEqual([]);
  });

  it('reports a failed write instead of throwing', async () => {
    await expect(recordActivity(t.db, { userId: 999999, kind: 'fetchRun', message: 'x' }, onError)).resolves.toBeUndefined();
    expect(failures).toHaveLength(1);
  });
});

describe('GET /activity', () => {
  it('lists newest first with the names of what each row points at', async () => {
    await recordActivity(t.db, { userId: t.userId, kind: 'fetchRun', message: 'Fetched 12 jobs', count: 12, sourceId }, onError);
    await recordActivity(t.db, {
      userId: t.userId, kind: 'applyEnded', message: 'Stopped: the site asks you to sign in', handoff: 'login', applicationId,
    }, onError);
    await recordActivity(t.db, {
      userId: t.userId, kind: 'dailyPick', message: 'Picked for today', jobId, searchProfileId: profileId,
    }, onError);
    const { items, nextCursor } = await list();
    expect(nextCursor).toBeNull();
    expect(items.map((i) => i.kind)).toEqual(['dailyPick', 'applyEnded', 'fetchRun']);
    expect(items[0]).toMatchObject({ jobTitle: 'Engineer', companyName: 'Acme', searchProfileName: 'Backend' });
    expect(items[1]).toMatchObject({ jobTitle: 'Engineer (snapshot)', companyName: 'Acme Inc', handoff: 'login' });
    const [source] = await t.db.select().from(sources).where(eq(sources.id, sourceId));
    expect(items[2]).toMatchObject({ count: 12, sourceName: source!.name, jobTitle: null, searchProfileName: null });
  });

  it('pages without repeats, filters by kind, and shows only the user’s own rows', async () => {
    for (let i = 0; i < 5; i++) {
      await recordActivity(t.db, { userId: t.userId, kind: i % 2 ? 'rescore' : 'fetchRun', message: `run ${i}` }, onError);
    }
    const [other] = await t.db.insert(users).values({ email: 'o@example.com', fullName: 'O' }).returning();
    await recordActivity(t.db, { userId: other!.id, kind: 'fetchRun', message: 'not yours' }, onError);

    const first = await list('?limit=2');
    const second = await list(`?limit=2&cursor=${first.nextCursor}`);
    const third = await list(`?limit=2&cursor=${second.nextCursor}`);
    expect([...first.items, ...second.items, ...third.items].map((i) => i.message)).toEqual([
      'run 4', 'run 3', 'run 2', 'run 1', 'run 0',
    ]);
    expect(third.nextCursor).toBeNull();
    expect((await list('?kind=rescore')).items.map((i) => i.message)).toEqual(['run 3', 'run 1']);
    const bad = await t.app.inject({ method: 'GET', url: '/api/v1/activity?cursor=nope' });
    expect(bad.statusCode).toBe(400);
  });

  it('keeps a row when the search profile it names is deleted', async () => {
    const [gone] = await t.db.insert(searchProfiles).values({ userId: t.userId, name: 'Old', salaryFloor: 1 }).returning();
    await recordActivity(t.db, { userId: t.userId, kind: 'rescore', message: 'Rescored', searchProfileId: gone!.id }, onError);
    await t.db.delete(searchProfiles).where(eq(searchProfiles.id, gone!.id));
    expect((await list()).items[0]).toMatchObject({ searchProfileId: null, searchProfileName: null });
  });
});
