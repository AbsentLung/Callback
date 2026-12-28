import { type Browser, type BrowserContext, chromium } from 'playwright';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { blockedWrites, guardWrites, isAtsHost, isLocal, isRead } from './writeGuard.js';

const req = (method: string, url: string, body?: string) => ({ method: () => method, url: () => url, postData: () => body ?? null });
const graphql = 'https://jobs.ashbyhq.com/api/non-user-graphql';

describe('isAtsHost', () => {
  it('matches the three ATSs and their subdomains only', () => {
    for (const u of ['https://job-boards.greenhouse.io/x', 'https://boards.greenhouse.io/embed', 'https://jobs.lever.co/a', 'https://jobs.ashbyhq.com/r']) {
      expect(isAtsHost(u), u).toBe(true);
    }
    for (const u of ['https://notgreenhouse.io/', 'https://lever.co.evil.test/', 'http://127.0.0.1:4100/apply', 'not a url']) {
      expect(isAtsHost(u), u).toBe(false);
    }
  });
});

describe('isRead', () => {
  it('allows GET, HEAD, OPTIONS and Ashby GraphQL queries, nothing else', () => {
    expect(isRead(req('GET', 'https://jobs.lever.co/a'))).toBe(true);
    expect(isRead(req('OPTIONS', 'https://x.test/'))).toBe(true);
    expect(isRead(req('POST', `${graphql}?op=ApiJobPosting`, JSON.stringify({ query: 'query ApiJobPosting { x }' })))).toBe(true);
    expect(isRead(req('POST', `${graphql}?op=ApiSetFormValue`, JSON.stringify({ query: 'mutation ApiSetFormValue { x }' })))).toBe(false);
    expect(isRead(req('POST', `${graphql}?op=X`, 'not json'))).toBe(false);
    // A "query" body anywhere else is still a write.
    expect(isRead(req('POST', 'https://uploads.test/non-user-graphql', JSON.stringify({ query: 'query x' })))).toBe(false);
    expect(isRead(req('PUT', 'https://jobs.lever.co/a'))).toBe(false);
  });
});

let browser: Browser;
let context: BrowserContext | undefined;
let hits: string[];
beforeAll(async () => { browser = await chromium.launch(); });
afterAll(() => browser.close());
afterEach(async () => {
  await context?.close();
  context = undefined;
});

/** Serves the given pages on real-looking hosts; every other request is answered empty. Records what got through. */
async function serve(pages: Record<string, string>): Promise<BrowserContext> {
  const ctx = await browser.newContext();
  context = ctx;
  hits = [];
  await ctx.route('**/*', (route) => {
    const r = route.request();
    const url = new URL(r.url());
    hits.push(`${r.method()} ${url.host}${url.pathname}${url.searchParams.get('op') ? `?op=${url.searchParams.get('op')}` : ''}`);
    const html = pages[`${url.host}${url.pathname}`];
    return route.fulfill(html ? { contentType: 'text/html', body: html } : { body: '{}' });
  });
  await guardWrites(ctx);
  return ctx;
}

const post = (url: string, body: string, cors = false) =>
  `fetch(${JSON.stringify(url)}, { method: 'POST', ${cors ? "mode: 'no-cors', " : "headers: { 'content-type': 'application/json' }, "}body: ${JSON.stringify(body)} })`;

describe('guardWrites', () => {
  it('on Ashby, lets the form query through but blocks autosave and the resume upload on pick', async () => {
    const page = await (await serve({
      'jobs.ashbyhq.com/ramp/1/application': `<input id="fullName"><input id="cv" type="file"><script>
        ${post(`${graphql}?op=ApiJobPosting`, JSON.stringify({ query: 'query ApiJobPosting { jobPosting { id } }' }))};
        fullName.oninput = () => ${post(`${graphql}?op=ApiSetFormValue`, JSON.stringify({ query: 'mutation ApiSetFormValue { ok }' }))};
        cv.onchange = () => ${post('https://uploads.storage.test/put', 'file bytes', true)};
      </script>`,
    })).newPage();
    await page.goto('https://jobs.ashbyhq.com/ramp/1/application');
    await page.fill('#fullName', 'Joey');
    await page.setInputFiles('#cv', { name: 'resume.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF') });
    await expect.poll(() => blockedWrites(page.context()).length).toBe(2);
    expect(hits).toContain('POST jobs.ashbyhq.com/api/non-user-graphql?op=ApiJobPosting');
    expect(hits.filter((h) => h.includes('ApiSetFormValue') || h.includes('uploads.storage.test'))).toEqual([]);
    expect(blockedWrites(page.context())).toEqual(['POST jobs.ashbyhq.com/api/non-user-graphql', 'POST uploads.storage.test/put']);
  });

  it('on Lever, blocks the form POST', async () => {
    const page = await (await serve({
      'jobs.lever.co/palantir/1/apply': '<form method="post" action="/palantir/1/apply"><input name="name"><button>Submit application</button></form>',
    })).newPage();
    await page.goto('https://jobs.lever.co/palantir/1/apply');
    await page.click('button').catch(() => undefined);
    await expect.poll(() => blockedWrites(page.context())).toEqual(['POST jobs.lever.co/palantir/1/apply']);
    expect(hits.filter((h) => h.startsWith('POST'))).toEqual([]);
  });

  it('blocks writes from a Greenhouse form embedded in a company site, and from the site itself', async () => {
    const page = await (await serve({
      'careers.example.test/jobs/1': `<iframe src="https://boards.greenhouse.io/embed/job_app"></iframe><script>
        ${post('https://careers.example.test/analytics', 'pageview', true)};</script>`,
      'boards.greenhouse.io/embed/job_app': `<script>${post('https://uploads.storage.test/s3', 'file bytes', true)};</script>`,
    })).newPage();
    await page.goto('https://careers.example.test/jobs/1');
    await expect.poll(() => [...blockedWrites(page.context())].sort())
      .toEqual(['POST careers.example.test/analytics', 'POST uploads.storage.test/s3']);
    expect(hits.filter((h) => h.startsWith('POST'))).toEqual([]);
  });

  it("blocks a company site's own autosave and upload, not only the three ATSs", async () => {
    const page = await (await serve({
      'careers.acme.test/apply/1': `<input id="answer"><script>
        answer.oninput = () => ${post('https://careers.acme.test/api/draft', '{"answer":1}')};</script>`,
    })).newPage();
    await page.goto('https://careers.acme.test/apply/1');
    await page.fill('#answer', 'Mine');
    await expect.poll(() => blockedWrites(page.context())).toEqual(['POST careers.acme.test/api/draft']);
    expect(hits).toEqual(['GET careers.acme.test/apply/1']);
  });

  it('leaves local pages alone (the fake ATS), but not a local page posting to the web', async () => {
    const page = await (await serve({
      '127.0.0.1:4100/jobs/1': `<script>${post('http://127.0.0.1:4100/jobs/1/apply', '{}')};
        ${post('https://collect.example.test/beacon', 'x', true)};</script>`,
    })).newPage();
    await page.goto('http://127.0.0.1:4100/jobs/1');
    await expect.poll(() => blockedWrites(page.context())).toEqual(['POST collect.example.test/beacon']);
    expect(hits).toContain('POST 127.0.0.1:4100/jobs/1/apply');
  });
});

describe('isLocal', () => {
  it('counts this machine and non-web URLs as local', () => {
    for (const u of ['http://127.0.0.1:4100/a', 'http://localhost:3000/', 'http://[::1]:80/', 'http://app.localhost/', 'about:blank', 'data:text/html,x']) {
      expect(isLocal(u), u).toBe(true);
    }
    for (const u of ['https://jobs.lever.co/a', 'https://careers.acme.test/', 'http://192.168.1.5/', 'https://127.0.0.1.example.test/']) {
      expect(isLocal(u), u).toBe(false);
    }
  });
});
