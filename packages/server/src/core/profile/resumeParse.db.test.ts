import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { LlmRequest } from '../../llm/llm.js';
import { createTestApp, resetDb, type TestApp } from '../testApp.js';

const modelReply = {
  basics: { fullName: 'Sam Rivera', email: 'sam@example.com', phone: null, linkedinUrl: null, githubUrl: null },
  skills: [{ name: 'TypeScript', years: 5 }],
  workHistory: [{ company: 'Acme Corp', title: 'Senior Engineer', startDate: '2021-03-01', endDate: null }],
  education: [],
};

// Fake model: records each request; set `down` to simulate Ollama being unreachable.
const llm = {
  requests: [] as LlmRequest[],
  down: false,
  async generate(request: LlmRequest) {
    this.requests.push(request);
    if (this.down) throw new Error('connect ECONNREFUSED');
    return JSON.stringify(modelReply);
  },
};

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp({ llm });
});
beforeEach(async () => {
  await resetDb(t.db);
  llm.requests = [];
  llm.down = false;
});
afterAll(() => t.close());

async function uploadFixture(name: string, mimetype: string) {
  const content = await readFile(new URL(`./fixtures/${name}`, import.meta.url));
  const boundary = '----callbacktest';
  const head = `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: ${mimetype}\r\n\r\n`;
  await t.app.inject({
    method: 'PUT',
    url: '/api/v1/me/resume',
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
    payload: Buffer.concat([Buffer.from(head), content, Buffer.from(`\r\n--${boundary}--\r\n`)]),
  });
}

const parse = () => t.app.inject({ method: 'POST', url: '/api/v1/me/resume/parse' });

describe('POST /me/resume/parse', () => {
  it('404s without a resume', async () => {
    expect((await parse()).statusCode).toBe(404);
  });

  it('sends the extracted text to the model and returns proposals without saving them', async () => {
    await uploadFixture('resume.docx', 'application/octet-stream');
    const res = await parse();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ...modelReply, dropped: 0, truncated: false });
    expect(llm.requests[0]).toMatchObject({ json: true, temperature: 0 });
    expect(llm.requests[0]!.prompt).toContain('Acme Corp, Senior Engineer');

    expect((await t.app.inject({ method: 'GET', url: '/api/v1/me/skills' })).json()).toEqual([]);
  });

  it('returns 502 when the model is unreachable', async () => {
    await uploadFixture('resume.pdf', 'application/pdf');
    llm.down = true;
    const res = await parse();
    expect(res.statusCode).toBe(502);
    expect(res.json()).toEqual({ error: 'The resume reader is unavailable' });
  });
});
