import { watchedCompanySchema } from '@callback/shared';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { companies, companyBoards, sources, users } from '../../db/schema/index.js';
import { companiesToFetch } from '../../fetch/run/runFetch.js';
import { buildApp } from '../app.js';
import { createTestApp, noLlm, resetDb, type TestApp } from '../testApp.js';
import { companyRow } from '../../db/companies.js';

let t: TestApp;
let greenhouse: number;
let jobBoard: number;
beforeAll(async () => {
  t = await createTestApp();
});
beforeEach(async () => {
  await resetDb(t.db);
  const byName = async (name: string) => (await t.db.select().from(sources).where(eq(sources.name, name)))[0]!.id;
  greenhouse = await byName('Greenhouse');
  jobBoard = await byName('Remotive');
});
afterAll(() => t.close());

const call = (method: 'GET' | 'POST' | 'DELETE', url: string, payload?: object) =>
  t.app.inject({ method, url: `/api/v1${url}`, ...(payload ? { payload } : {}) });

describe('watched companies', () => {
  it('watches a new company by name, reusing an existing one in any case or legal form', async () => {
    const [acme] = await t.db.insert(companies).values(companyRow('Acme')).returning();
    const res = await call('POST', '/me/watched-companies', { name: 'Acme, Inc.' });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ id: acme!.id, name: 'Acme', boards: [] });

    const made = (await call('POST', '/me/watched-companies', { name: '  GitLab ' })).json();
    expect(made.name).toBe('GitLab');
    const list = (await call('GET', '/me/watched-companies')).json();
    expect(list.map((c: { name: string }) => c.name)).toEqual(['Acme', 'GitLab']);
    list.forEach((c: unknown) => watchedCompanySchema.parse(c));
  });

  it('watches by id, 404s an unknown id, 409s a repeat, 400s a bad body', async () => {
    const [acme] = await t.db.insert(companies).values(companyRow('Acme')).returning();
    expect((await call('POST', '/me/watched-companies', { companyId: acme!.id })).statusCode).toBe(201);
    expect((await call('POST', '/me/watched-companies', { companyId: acme!.id })).statusCode).toBe(409);
    expect((await call('POST', '/me/watched-companies', { companyId: 99999 })).statusCode).toBe(404);
    expect((await call('POST', '/me/watched-companies', { name: '' })).statusCode).toBe(400);
    expect((await call('POST', '/me/watched-companies', { companyId: acme!.id, name: 'x' })).statusCode).toBe(400);
  });

  it('unwatches, keeping the company; 404 when not watched', async () => {
    const { id } = (await call('POST', '/me/watched-companies', { name: 'Acme' })).json();
    expect((await call('DELETE', `/me/watched-companies/${id}`)).statusCode).toBe(204);
    expect((await call('GET', '/me/watched-companies')).json()).toEqual([]);
    expect((await call('DELETE', `/me/watched-companies/${id}`)).statusCode).toBe(404);
    expect(await t.db.select().from(companies).where(eq(companies.id, id))).toHaveLength(1);
  });

  it('keeps each user’s watch list separate', async () => {
    await call('POST', '/me/watched-companies', { name: 'Acme' });
    const [o] = await t.db.insert(users).values({ email: 'o@example.com', fullName: 'O' }).returning();
    const app = buildApp({ db: t.db, storage: t.storage, llm: noLlm, queue: t.queue, userId: o!.id });
    expect((await app.inject({ method: 'GET', url: '/api/v1/me/watched-companies' })).json()).toEqual([]);
    await app.close();
  });
});

describe('company boards', () => {
  it('adds a board that Fetch then picks up, listed under the watched company', async () => {
    const { id } = (await call('POST', '/me/watched-companies', { name: 'GitLab' })).json();
    expect(await companiesToFetch(t.db, [t.userId])).toEqual([]);

    const res = await call('POST', `/companies/${id}/boards`, { sourceId: greenhouse, boardToken: 'gitlab' });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ sourceId: greenhouse, sourceName: 'Greenhouse', boardToken: 'gitlab' });
    expect((await call('GET', '/me/watched-companies')).json()[0].boards).toEqual([res.json()]);
    expect(await companiesToFetch(t.db, [t.userId])).toEqual([id]);
  });

  it('refuses non-board sources, bad tokens, unknown companies and duplicates', async () => {
    const { id } = (await call('POST', '/me/watched-companies', { name: 'GitLab' })).json();
    expect((await call('POST', `/companies/${id}/boards`, { sourceId: jobBoard, boardToken: 'gitlab' })).statusCode).toBe(400);
    expect((await call('POST', `/companies/${id}/boards`, { sourceId: greenhouse, boardToken: 'a/b' })).statusCode).toBe(400);
    expect((await call('POST', '/companies/99999/boards', { sourceId: greenhouse, boardToken: 'x' })).statusCode).toBe(404);
    await call('POST', `/companies/${id}/boards`, { sourceId: greenhouse, boardToken: 'gitlab' });
    expect((await call('POST', `/companies/${id}/boards`, { sourceId: greenhouse, boardToken: 'gitlab' })).statusCode).toBe(409);
  });

  it('removes a board; 404 when it isn’t there', async () => {
    const { id } = (await call('POST', '/me/watched-companies', { name: 'GitLab' })).json();
    await call('POST', `/companies/${id}/boards`, { sourceId: greenhouse, boardToken: 'gitlab' });
    expect((await call('DELETE', `/companies/${id}/boards/${greenhouse}/gitlab`)).statusCode).toBe(204);
    expect(await t.db.select().from(companyBoards)).toEqual([]);
    expect((await call('DELETE', `/companies/${id}/boards/${greenhouse}/gitlab`)).statusCode).toBe(404);
  });
});
