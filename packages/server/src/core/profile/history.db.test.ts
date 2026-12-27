import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { users } from '../../db/schema/index.js';
import { buildApp } from '../app.js';
import { createTestApp, noLlm, resetDb, type TestApp } from '../testApp.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
beforeEach(() => resetDb(t.db));
afterAll(() => t.close());

const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: object) =>
  t.app.inject({ method, url: `/api/v1${url}`, payload });

async function otherUsersRowId(path: string, body: object): Promise<number> {
  const [other] = await t.db
    .insert(users)
    .values({ email: 'other@example.com', fullName: 'Other' })
    .returning();
  const otherApp = buildApp({ db: t.db, storage: t.storage, llm: noLlm, queue: t.queue, userId: other!.id });
  const res = await otherApp.inject({ method: 'POST', url: `/api/v1${path}`, payload: body });
  await otherApp.close();
  return res.json().id;
}

describe('/me/skills', () => {
  it('adds by id or by name, reusing a skill whatever its casing', async () => {
    const first = await call('POST', '/me/skills', { name: 'TypeScript', years: 5 });
    expect(first.statusCode).toBe(201);
    const again = await call('POST', '/me/skills', { name: 'typescript', years: 6 });
    expect(again.json()).toEqual({ ...first.json(), years: 6 });

    const created = await call('POST', '/me/skills', { name: 'Elm (test)', years: null });
    expect(created.json()).toMatchObject({ name: 'Elm (test)', years: null });

    const list = (await call('GET', '/me/skills')).json();
    expect(list.map((s: { name: string }) => s.name)).toEqual(['Elm (test)', 'TypeScript']);
  });

  it('rejects an unknown skill id and deletes only skills you have', async () => {
    expect((await call('POST', '/me/skills', { skillId: 999999, years: 1 })).statusCode).toBe(400);
    const { skillId } = (await call('POST', '/me/skills', { name: 'Go', years: 2 })).json();
    expect((await call('DELETE', `/me/skills/${skillId}`)).statusCode).toBe(204);
    expect((await call('DELETE', `/me/skills/${skillId}`)).statusCode).toBe(404);
  });
});

describe('/me/work-history', () => {
  const job = { company: 'Acme', title: 'Engineer', startDate: '2020-01-01', endDate: null };

  it('creates, lists newest first, edits and deletes', async () => {
    const { id } = (await call('POST', '/me/work-history', job)).json();
    await call('POST', '/me/work-history', { ...job, startDate: '2023-05-01' });
    const list = (await call('GET', '/me/work-history')).json();
    expect(list.map((w: { startDate: string }) => w.startDate)).toEqual([
      '2023-05-01', '2020-01-01',
    ]);

    const edited = await call('PATCH', `/me/work-history/${id}`, { endDate: '2023-04-30' });
    expect(edited.json()).toEqual({ ...job, id, endDate: '2023-04-30' });
    expect((await call('DELETE', `/me/work-history/${id}`)).statusCode).toBe(204);
    expect((await call('PATCH', `/me/work-history/${id}`, { title: 'X' })).statusCode).toBe(404);
  });

  it("can't touch another user's rows", async () => {
    const id = await otherUsersRowId('/me/work-history', job);
    expect((await call('PATCH', `/me/work-history/${id}`, { title: 'X' })).statusCode).toBe(404);
    expect((await call('DELETE', `/me/work-history/${id}`)).statusCode).toBe(404);
    expect((await call('GET', '/me/work-history')).json()).toEqual([]);
  });
});

describe('/me/education', () => {
  const school = {
    school: 'State U', degree: 'bachelor', fieldOfStudy: 'CS',
    startDate: '2012-09-01', endDate: '2016-05-15', gpa: 3.5,
  };

  it('round-trips gpa as a number and clears it with null', async () => {
    const created = await call('POST', '/me/education', school);
    expect(created.statusCode).toBe(201);
    const { id } = created.json();
    expect(created.json()).toEqual({ ...school, id });

    expect((await call('PATCH', `/me/education/${id}`, { gpa: null })).json().gpa).toBeNull();
    expect((await call('PATCH', `/me/education/${id}`, { gpa: 3.75 })).json().gpa).toBe(3.75);
    expect((await call('GET', '/me/education')).json()).toHaveLength(1);
  });

  it('rejects a bad degree and hides other users’ rows', async () => {
    expect((await call('POST', '/me/education', { ...school, degree: 'phd' })).statusCode).toBe(400);
    const id = await otherUsersRowId('/me/education', school);
    expect((await call('DELETE', `/me/education/${id}`)).statusCode).toBe(404);
  });
});
