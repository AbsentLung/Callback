import { answersPageSchema } from '@callback/shared';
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

const items = async (query = '') => {
  const res = await call('GET', `/answers${query}`);
  expect(res.statusCode).toBe(200);
  return answersPageSchema.parse(res.json()).items;
};

const save = async (question: string, answer = 'Yes.') => {
  const res = await call('POST', '/answers', { question, answer });
  expect(res.statusCode).toBe(201);
  return res.json();
};

describe('/answers', () => {
  it('saves as approved and lists newest first', async () => {
    const first = await save('Are you authorized to work in the US?');
    expect(first).toMatchObject({ approved: true, firstUsedAt: null });
    expect(Date.parse(first.createdAt)).toBeGreaterThan(Date.now() - 60_000);
    await save('Why do you want to work here?', 'I use the product daily.');
    expect((await items()).map((a) => a.id)).toEqual([first.id + 1, first.id]);
  });

  it('finds questions by similar wording, closest first, including typos and substrings', async () => {
    await save('Are you legally authorized to work in the United States?');
    await save('Will you now or in the future require visa sponsorship?');
    await save('What is your desired salary?');

    const hits = await items(`?q=${encodeURIComponent('authorised to work')}`);
    expect(hits[0]!.question).toMatch(/legally authorized/);
    expect(hits.some((a) => /salary/.test(a.question))).toBe(false);

    expect(await items('?q=sponsor')).toHaveLength(1);
    expect(await items('?q=100%25')).toEqual([]);
  });

  it('searches answers too, not just questions', async () => {
    await save('Tell us about a project you led', 'I rebuilt our Kafka consumer fleet.');
    await save('Why us?', 'Your API docs are great.');
    expect((await items('?q=kafka')).map((a) => a.question)).toEqual(['Tell us about a project you led']);
    expect((await items('?q=kafak%20consumer')).map((a) => a.question)).toEqual(['Tell us about a project you led']);
  });

  it('pages lists and search results without skipping or repeating', async () => {
    for (let i = 0; i < 5; i++) await save(`Question ${i}?`, `Answer about pipelines ${i}`);
    await save('Unrelated?', 'Nothing here');
    const walk = async (query: string) => {
      const seen: string[] = [];
      let cursor: string | null = null;
      do {
        const res = await call('GET', `/answers?limit=2${query}${cursor ? `&cursor=${cursor}` : ''}`);
        const page = answersPageSchema.parse(res.json());
        seen.push(...page.items.map((a) => a.question));
        cursor = page.nextCursor;
      } while (cursor);
      return seen;
    };
    const all = await walk('');
    expect(all).toHaveLength(6);
    expect(new Set(all).size).toBe(6);
    const found = await walk('&q=pipelines');
    expect(found.sort()).toEqual(['Question 0?', 'Question 1?', 'Question 2?', 'Question 3?', 'Question 4?']);
    expect((await call('GET', '/answers?cursor=nope')).statusCode).toBe(400);
  });

  it('refuses a second answer to the same question, ignoring case', async () => {
    const a = await save('Notice period?');
    expect((await call('POST', '/answers', { question: 'notice PERIOD?', answer: '2 weeks' })).statusCode).toBe(409);
    const b = await save('Start date?');
    expect((await call('PATCH', `/answers/${b.id}`, { question: 'NOTICE period?' })).statusCode).toBe(409);
    expect((await call('PATCH', `/answers/${a.id}`, { question: 'Notice Period?' })).statusCode).toBe(200);
  });

  it('edits, unapproves and deletes only your own answers', async () => {
    const a = await save('Notice period?', 'Two weeks.');
    const edited = await call('PATCH', `/answers/${a.id}`, { answer: 'Three weeks.', approved: false });
    expect(edited.json()).toMatchObject({ answer: 'Three weeks.', approved: false });

    const [other] = await t.db.insert(users).values({ email: 'o@example.com', fullName: 'O' }).returning();
    const otherApp = buildApp({ db: t.db, storage: t.storage, llm: noLlm, queue: t.queue, userId: other!.id });
    const theirs = (url: string, method: 'PATCH' | 'DELETE' | 'GET') =>
      otherApp.inject({ method, url: `/api/v1${url}`, payload: method === 'PATCH' ? { answer: 'x' } : undefined });
    expect((await theirs(`/answers/${a.id}`, 'PATCH')).statusCode).toBe(404);
    expect((await theirs(`/answers/${a.id}`, 'DELETE')).statusCode).toBe(404);
    expect((await theirs('/answers', 'GET')).json()).toEqual({ items: [], nextCursor: null });
    await otherApp.close();

    expect((await call('DELETE', `/answers/${a.id}`)).statusCode).toBe(204);
    expect((await call('DELETE', `/answers/${a.id}`)).statusCode).toBe(404);
  });

  it('validates bodies', async () => {
    expect((await call('POST', '/answers', { question: ' ', answer: 'x' })).statusCode).toBe(400);
    const a = await save('Q?');
    expect((await call('PATCH', `/answers/${a.id}`, {})).statusCode).toBe(400);
  });
});
