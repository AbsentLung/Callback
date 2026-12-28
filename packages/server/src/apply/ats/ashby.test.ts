import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { BrowserContext } from 'playwright';
import { describe, expect, it } from 'vitest';
import { useFakeAts } from '../fakeAts/testHarness.js';
import { readScreen } from '../formReader.js';
import { ashbyFields, watchAshbyForm } from './ashby.js';

const { h } = useFakeAts();
const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
const url = 'https://jobs.ashbyhq.com/ramp/1/application';
const graphql = 'https://jobs.ashbyhq.com/api/non-user-graphql?op=ApiJobPosting';

/** The saved Ashby form on its real host; like the real page, it loads its form data with a GraphQL query. */
async function ashbyPage(posting: string, watch = true) {
  const context = await h.browser.newContext();
  const form = await readFile(`${fixtures}ashby.form.html`, 'utf8');
  await context.route('https://jobs.ashbyhq.com/**', (route) => route.fulfill(route.request().url().includes('non-user-graphql')
    ? { contentType: 'application/json', body: posting }
    : { contentType: 'text/html', body: `${form}<script>fetch(${JSON.stringify(graphql)}, { method: 'POST',
        headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: 'query ApiJobPosting { x }' }) });</script>` }));
  if (watch) watchAshbyForm(context);
  const page = await context.newPage();
  await page.goto(url);
  return { context, page };
}

const savedPosting = () => readFile(`${fixtures}ashby.jobPosting.json`, 'utf8');
const done = (context: BrowserContext) => context.close();

describe('Ashby questions from the form its page loads (saved page)', () => {
  it("marks the location and Yes/No questions required, as Ashby's data says", async () => {
    const { context, page } = await ashbyPage(await savedPosting());
    await expect.poll(async () => (await readScreen(page)).questions.find((q) => q.name === '_systemfield_location')?.required)
      .toBe(true);
    const { questions } = await readScreen(page);
    expect(questions.filter((q) => q.kind === 'combobox' || q.kind === 'choice').map((q) => [q.name.slice(0, 8), q.required]))
      .toEqual([['_systemf', true], ['09a2da81', true], ['f7babe90', true]]);
    expect(questions.find((q) => q.name === '09a2da81-3465-49de-9678-080a26ca8cb1')?.label)
      .toBe('Are you based in London, or able to commute to our London office five days a week?');
    await done(context);
  });

  it("keeps the page's own read when nothing was captured or the response is a shape we don't know", async () => {
    for (const [posting, watch] of [[await savedPosting(), false], ['{"data":{"unexpected":true}}', true]] as const) {
      const { context, page } = await ashbyPage(posting, watch);
      await page.waitForTimeout(300);
      expect((await readScreen(page)).questions.find((q) => q.name === '_systemfield_location')?.required).toBe(false);
      await done(context);
    }
  });
});

// Optional and local only: the gitignored recording, replayed offline, so Ashby's own page makes the request.
const har = fileURLToPath(new URL('./recordings/ashby.har', import.meta.url));
it.skipIf(!existsSync(har))('reads required from the real Ashby page, replayed', async () => {
  const context = await h.browser.newContext();
  await context.routeFromHAR(har, { notFound: 'abort' });
  watchAshbyForm(context);
  const page = await context.newPage();
  await page.goto('https://jobs.ashbyhq.com/ramp/a6f959cb-1076-40d5-bfd1-7293cc77826b/application');
  await expect.poll(async () => (await readScreen(page)).questions.filter((q) => q.kind === 'choice' && q.required).length,
    { timeout: 15_000 }).toBe(2);
  await done(context);
});

describe('ashbyFields', () => {
  it('reads label, required and select options, and skips hidden fields', () => {
    const entry = (path: string, extra: object = {}) => ({ isRequired: false, field: { path, title: ` ${path}  title `, ...extra } });
    const fields = ashbyFields({ data: { jobPosting: { applicationForm: { sections: [{ fieldEntries: [
      { ...entry('size', { selectableValues: [{ label: '1-10', value: 'a' }, { label: '11-50', value: 'b' }] }), isRequired: true },
      { ...entry('secret'), isHidden: true },
    ] }] } } } });
    expect([...fields]).toEqual([['size', { label: 'size title', required: true, options: ['1-10', '11-50'] }]]);
  });
});
