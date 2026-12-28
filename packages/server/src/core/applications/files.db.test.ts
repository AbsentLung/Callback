import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { companyRow } from '../../db/companies.js';
import { applications, companies, jobs, matches, searchProfiles, sources } from '../../db/schema/index.js';
import { createTestApp, resetDb, type TestApp, testServiceToken } from '../testApp.js';

let t: TestApp;
let appId: number;
let matchId: number;
const pdf = Buffer.from('%PDF-1.7\nletter');

beforeAll(async () => {
  t = await createTestApp();
});
beforeEach(async () => {
  await resetDb(t.db);
  const [p] = await t.db.insert(searchProfiles).values({ userId: t.userId, name: 'SWE', salaryFloor: 1 }).returning();
  const [c] = await t.db.insert(companies).values(companyRow('Acme')).returning();
  const [s] = await t.db.select().from(sources).limit(1);
  const [j] = await t.db.insert(jobs).values({
    companyId: c!.id, sourceId: s!.id, externalId: 'e', url: 'https://x', title: 'Engineer', titleKey: 'engineer', raw: {},
  }).returning();
  matchId = (await t.db.insert(matches).values({ searchProfileId: p!.id, jobId: j!.id, score: 1 }).returning())[0]!.id;
  await t.storage.put('resumes/1/sent.pdf', Buffer.from('%PDF-1.7\nresume'));
  appId = await addAttempt();
});
afterAll(() => t.close());

async function addAttempt(fields: Partial<typeof applications.$inferInsert> = {}) {
  const [a] = await t.db.insert(applications).values({
    matchId, mode: 'A', resumeKey: 'resumes/1/sent.pdf', resumeName: 'Zoë "the" résumé.pdf', title: 'Engineer',
    companyName: 'Acme', url: 'https://x', workSetup: 'remote', ...fields,
  }).returning();
  return a!.id;
}
const row = async (id: number) => (await t.db.select().from(applications).where(eq(applications.id, id)))[0]!;

function uploadLetter(id: number, filename = 'Cover letter – Acme.pdf', content = pdf) {
  const boundary = '----callbacktest';
  const head = `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: application/pdf\r\n\r\n`;
  return t.app.inject({
    method: 'PUT', url: `/api/v1/applications/${id}/cover-letter`,
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
    payload: Buffer.concat([Buffer.from(head), content, Buffer.from(`\r\n--${boundary}--\r\n`)]),
  });
}

describe('GET /applications/:id/resume', () => {
  it('sends the resume this attempt used, with its name safely encoded', async () => {
    const res = await t.app.inject({ method: 'GET', url: `/api/v1/applications/${appId}/resume` });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-disposition']).toBe(
      `attachment; filename="Zo_ _the_ r_sum_.pdf"; filename*=UTF-8''Zo%C3%AB%20%22the%22%20r%C3%A9sum%C3%A9.pdf`,
    );
    expect(res.body).toBe('%PDF-1.7\nresume');
  });

  it('404s an unknown attempt or a missing file', async () => {
    expect((await t.app.inject({ method: 'GET', url: '/api/v1/applications/999999/resume' })).statusCode).toBe(404);
    await t.storage.delete('resumes/1/sent.pdf');
    expect((await t.app.inject({ method: 'GET', url: `/api/v1/applications/${appId}/resume` })).statusCode).toBe(404);
  });
});

describe('PUT /applications/:id/cover-letter', () => {
  it('stores the letter and its name, and Apply sees both', async () => {
    expect((await uploadLetter(appId)).statusCode).toBe(204);
    const a = await row(appId);
    expect(a.coverLetterName).toBe('Cover letter – Acme.pdf');
    expect(Buffer.from(await t.storage.get(a.coverLetterKey!)).toString()).toBe('%PDF-1.7\nletter');
    const target = await t.app.inject({
      method: 'GET', url: `/api/v1/internal/applications/${appId}`, headers: { authorization: `Bearer ${testServiceToken}` },
    });
    expect(target.json()).toMatchObject({ coverLetterKey: a.coverLetterKey, coverLetterName: 'Cover letter – Acme.pdf' });
  });

  it('deletes a replaced letter only when no other attempt uses it', async () => {
    await uploadLetter(appId);
    const first = (await row(appId)).coverLetterKey!;
    await t.db.update(applications).set({ endedAt: new Date(), handoff: 'login' }).where(eq(applications.id, appId));
    const retry = await t.app.inject({ method: 'POST', url: `/api/v1/applications/${appId}/retry` });
    const retryId = retry.json().id;
    expect(await row(retryId)).toMatchObject({ coverLetterKey: first, coverLetterName: 'Cover letter – Acme.pdf' });

    await uploadLetter(retryId, 'v2.pdf');
    expect(Buffer.from(await t.storage.get(first)).toString()).toBe('%PDF-1.7\nletter');
    const second = (await row(retryId)).coverLetterKey!;
    await uploadLetter(retryId, 'v3.pdf');
    await expect(t.storage.get(second)).rejects.toThrow();
  });

  it('409s once submitted, 415s other files, 404s unknown attempts', async () => {
    expect((await uploadLetter(appId, 'notes.txt', Buffer.from('hello'))).statusCode).toBe(415);
    expect((await uploadLetter(999999)).statusCode).toBe(404);
    await t.db.update(applications).set({ endedAt: new Date(), appliedAt: new Date() }).where(eq(applications.id, appId));
    expect((await uploadLetter(appId)).statusCode).toBe(409);
  });
});
