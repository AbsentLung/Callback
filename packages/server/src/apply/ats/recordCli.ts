/**
 * Records one logged-out public posting per ATS, then writes the trimmed fixtures the tests use.
 *   npm run ats:record -w @callback/server            record all three, then trim
 *   npm run ats:record -w @callback/server -- --trim  trim the existing recordings only (no network)
 * Never submits: every request that could write is aborted, and nothing is clicked.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Request } from 'playwright';
import { type AtsName, trimAshbyPosting, trimForm, trimGreenhouseQuestions } from './trim.js';

// Open postings when recorded (2026-12-27); swap in new ones when these close.
const postings: Record<AtsName, string> = {
  greenhouse: 'https://job-boards.greenhouse.io/gitlab/jobs/8955474002',
  lever: 'https://jobs.lever.co/palantir/6ed76ce8-4156-4b60-b120-403538bd66cd/apply',
  ashby: 'https://jobs.ashbyhq.com/ramp/a6f959cb-1076-40d5-bfd1-7293cc77826b/application',
};
const greenhouseQuestions = 'https://boards-api.greenhouse.io/v1/boards/gitlab/jobs/8955474002?questions=true';

export const recordingsDir = fileURLToPath(new URL('./recordings/', import.meta.url));
export const fixturesDir = fileURLToPath(new URL('./fixtures/', import.meta.url));

// Ashby's page reads its form through GraphQL POSTs; only queries pass, never a mutation (it autosaves values).
function readOnly(req: Request): boolean {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method())) return true;
  if (!req.url().includes('/api/non-user-graphql')) return false;
  const query: unknown = (req.postDataJSON() as { query?: unknown } | null)?.query;
  return typeof query === 'string' && /^\s*query\b/.test(query);
}

async function record(browser: Browser, ats: AtsName): Promise<void> {
  const context = await browser.newContext({ recordHar: { path: `${recordingsDir}${ats}.har`, content: 'embed' } });
  const page = await context.newPage();
  const blocked: string[] = [];
  await page.route('**/*', (route) => {
    if (readOnly(route.request())) return route.continue();
    blocked.push(`${route.request().method()} ${new URL(route.request().url()).host}`);
    return route.abort();
  });
  let posting: unknown = null;
  page.on('response', (res) => {
    if (res.url().includes('op=ApiJobPosting')) res.json().then((b: unknown) => { posting = b; }, () => {});
  });
  await page.goto(postings[ats], { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {});
  await writeFile(`${recordingsDir}${ats}.rendered.html`, await page.content());
  if (ats === 'ashby') await writeFile(`${recordingsDir}ashby.jobPosting.json`, JSON.stringify(posting));
  if (ats === 'greenhouse') {
    const res = await context.request.get(greenhouseQuestions);
    await writeFile(`${recordingsDir}greenhouse.questions.json`, await res.text());
  }
  await context.close();
  console.log(`${ats}: recorded; blocked ${blocked.length} writes (${[...new Set(blocked)].join(', ') || 'none'})`);
}

async function trim(browser: Browser, ats: AtsName): Promise<void> {
  const html = await readFile(`${recordingsDir}${ats}.rendered.html`, 'utf8');
  const header = `<!-- ${postings[ats]} recorded ${new Date().toISOString().slice(0, 10)}; trimmed by recordCli.ts -->\n`;
  await writeFile(`${fixturesDir}${ats}.form.html`, `${header}${await trimForm(browser, html)}\n`);
  if (ats === 'greenhouse') {
    const body = JSON.parse(await readFile(`${recordingsDir}greenhouse.questions.json`, 'utf8')) as Record<string, unknown>;
    await writeFile(`${fixturesDir}greenhouse.questions.json`, `${JSON.stringify(trimGreenhouseQuestions(body), null, 1)}\n`);
  }
  if (ats === 'ashby') {
    const body = JSON.parse(await readFile(`${recordingsDir}ashby.jobPosting.json`, 'utf8')) as Parameters<typeof trimAshbyPosting>[0];
    await writeFile(`${fixturesDir}ashby.jobPosting.json`, `${JSON.stringify(trimAshbyPosting(body), null, 1)}\n`);
  }
}

async function main(): Promise<void> {
  const trimOnly = process.argv.includes('--trim');
  await mkdir(recordingsDir, { recursive: true });
  await mkdir(fixturesDir, { recursive: true });
  const browser = await chromium.launch();
  try {
    for (const ats of Object.keys(postings) as AtsName[]) {
      if (!trimOnly) await record(browser, ats);
      await trim(browser, ats);
    }
  } finally {
    await browser.close();
  }
}

await main();
