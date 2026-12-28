import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  applications, companies, jobs, matches, searchProfiles, sources, users,
} from '../../db/schema/index.js';
import { BlobNotFoundError } from '../../storage/blobStorage.js';
import { createTestApp, resetDb, type TestApp } from '../testApp.js';
import { companyRow } from '../../db/companies.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
beforeEach(() => resetDb(t.db));
afterAll(() => t.close());

const pdf = Buffer.from('%PDF-1.7\nfake resume body');
const docx = Buffer.from('PK\x03\x04fake docx body');

function upload(content: Buffer, filename: string, mimetype: string) {
  const boundary = '----callbacktest';
  const head = `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${mimetype}\r\n\r\n`;
  const payload = Buffer.concat([Buffer.from(head), content, Buffer.from(`\r\n--${boundary}--\r\n`)]);
  return t.app.inject({
    method: 'PUT',
    url: '/api/v1/me/resume',
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
    payload,
  });
}

const download = () => t.app.inject({ method: 'GET', url: '/api/v1/me/resume' });

async function storedKey(): Promise<string> {
  const [row] = await t.db.select().from(users).where(eq(users.id, t.userId));
  return row!.resumeKey!;
}

async function applicationSentWith(resumeKey: string): Promise<void> {
  const [company] = await t.db.insert(companies).values(companyRow('Acme')).returning();
  const [source] = await t.db.select().from(sources).limit(1);
  const [job] = await t.db
    .insert(jobs)
    .values({
      companyId: company!.id, sourceId: source!.id, externalId: 'x1',
      url: 'https://example.com/job', title: 'Engineer', titleKey: 'engineer', raw: {},
    })
    .returning();
  const [profile] = await t.db
    .insert(searchProfiles)
    .values({ userId: t.userId, name: 'SWE', salaryFloor: 100000 })
    .returning();
  const [match] = await t.db
    .insert(matches)
    .values({ searchProfileId: profile!.id, jobId: job!.id, score: 1 })
    .returning();
  await t.db.insert(applications).values({
    matchId: match!.id, mode: 'A', resumeKey, title: 'Engineer', companyName: 'Acme',
    url: 'https://example.com/job', workSetup: 'remote',
  });
}

describe('/me/resume', () => {
  it('404s before anything is uploaded', async () => {
    expect((await download()).statusCode).toBe(404);
  });

  it('stores a PDF and serves the same bytes back', async () => {
    const res = await upload(pdf, 'Joey CV.pdf', 'application/pdf');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ hasResume: true, resumeName: 'Joey CV.pdf' });
    expect(Date.parse(res.json().resumeUploadedAt)).toBeGreaterThan(Date.now() - 60_000);
    expect(await storedKey()).toMatch(/^resumes\/\d+\/[0-9a-f-]+\.pdf$/);

    const got = await download();
    expect(got.headers['content-type']).toBe('application/pdf');
    expect(got.headers['content-disposition']).toBe(
      `attachment; filename="Joey CV.pdf"; filename*=UTF-8''Joey%20CV.pdf`,
    );
    const [row] = await t.db.select().from(users).where(eq(users.id, t.userId));
    expect(row!.resumeName).toBe('Joey CV.pdf');
    expect(got.rawPayload.equals(pdf)).toBe(true);
  });

  it('replaces the resume and deletes the old file when nothing sent it', async () => {
    await upload(pdf, 'cv.pdf', 'application/pdf');
    const oldKey = await storedKey();
    await upload(docx, 'cv.docx', 'application/octet-stream');

    expect(await storedKey()).toMatch(/\.docx$/);
    expect((await download()).rawPayload.equals(docx)).toBe(true);
    await expect(t.storage.get(oldKey)).rejects.toBeInstanceOf(BlobNotFoundError);
  });

  it('keeps the old file when an application was sent with it', async () => {
    await upload(pdf, 'cv.pdf', 'application/pdf');
    const oldKey = await storedKey();
    await applicationSentWith(oldKey);
    await upload(docx, 'cv.docx', 'application/octet-stream');

    expect(Buffer.from(await t.storage.get(oldKey)).equals(pdf)).toBe(true);
  });

  it('rejects other file types, non-multipart bodies and files over 10 MB', async () => {
    expect((await upload(Buffer.from('hello'), 'cv.txt', 'text/plain')).statusCode).toBe(415);
    const json = await t.app.inject({ method: 'PUT', url: '/api/v1/me/resume', payload: { a: 1 } });
    expect(json.statusCode).toBe(415);

    const big = Buffer.concat([pdf, Buffer.alloc(10 * 1024 * 1024)]);
    expect((await upload(big, 'big.pdf', 'application/pdf')).statusCode).toBe(413);
    expect((await t.app.inject({ method: 'GET', url: '/api/v1/me' })).json().hasResume).toBe(false);
  });
});
