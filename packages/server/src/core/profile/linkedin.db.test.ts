import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { locations, userWorkHistory } from '../../db/schema/index.js';
import { createTestApp, resetDb, type TestApp } from '../testApp.js';
import { exportCsvs, exportZip } from './fixtures/linkedinExport.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
beforeEach(() => resetDb(t.db));
afterAll(() => t.close());

function upload(content: Buffer, filename = 'Basic_LinkedInDataExport.zip') {
  const boundary = '----callbacktest';
  const head = `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: application/zip\r\n\r\n`;
  return t.app.inject({
    method: 'POST', url: '/api/v1/me/linkedin-import',
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
    payload: Buffer.concat([Buffer.from(head), content, Buffer.from(`\r\n--${boundary}--\r\n`)]),
  });
}

describe('POST /me/linkedin-import', () => {
  it('proposes the profile, resolves the home location on the tree, and saves nothing', async () => {
    const res = await upload(await exportZip());
    expect(res.statusCode).toBe(200);
    const [brooklyn] = await t.db.select().from(locations).where(eq(locations.name, 'Brooklyn'));
    const listed = (await t.app.inject({ method: 'GET', url: '/api/v1/locations?q=Brooklyn' })).json();
    const asListed = listed.find((l: { id: number }) => l.id === brooklyn!.id);
    expect(asListed.path.length).toBeGreaterThan(0);
    expect(res.json()).toMatchObject({ basics: { fullName: 'Robin Quill' }, homeLocation: asListed, dropped: 2 });
    expect(Object.keys(res.json().homeLocation).sort()).toEqual(['id', 'kind', 'name', 'path']);
    expect(res.json().workHistory).toHaveLength(2);
    expect(await t.db.select().from(userWorkHistory)).toEqual([]);
  });

  it('leaves the home location empty for a place that is not in the tree', async () => {
    const profile = exportCsvs['Profile.csv']!.replace('Brooklyn, New York, United States', 'Lisbon, Portugal');
    const res = await upload(await exportZip({ ...exportCsvs, 'Profile.csv': profile }));
    expect(res.json().homeLocation).toBeNull();
  });

  it('takes exports past the 10 MB document limit, up to 25 MB', async () => {
    const big = { ...exportCsvs, 'messages.csv': 'x'.repeat(12 * 1024 * 1024) };
    const zip = await exportZip(big, 'STORE');
    expect((await upload(zip)).statusCode).toBe(200);
    const huge = await exportZip({ ...exportCsvs, 'messages.csv': 'x'.repeat(26 * 1024 * 1024) }, 'STORE');
    expect((await upload(huge)).statusCode).toBe(413);
  });

  it('refuses a non-ZIP and a non-multipart body', async () => {
    expect((await upload(Buffer.from('%PDF-1.7'), 'cv.pdf')).statusCode).toBe(400);
    const res = await t.app.inject({ method: 'POST', url: '/api/v1/me/linkedin-import', payload: {} });
    expect(res.statusCode).toBe(415);
  });
});
