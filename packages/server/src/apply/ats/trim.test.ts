import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { type Browser, chromium } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type AtsName, maxOptions, trimAshbyPosting, trimForm, trimGreenhouseQuestions } from './trim.js';

const fixturesDir = fileURLToPath(new URL('./fixtures/', import.meta.url));
const recordingsDir = fileURLToPath(new URL('./recordings/', import.meta.url));

let browser: Browser;
beforeAll(async () => { browser = await chromium.launch(); });
afterAll(() => browser.close());

// The repo is public: fixtures must never carry page code, captcha widgets or session values.
describe('committed ATS fixtures', () => {
  it('hold no scripts, captcha widgets, tokens, secrets or account ids', async () => {
    const files = await readdir(fixturesDir);
    expect(files.sort()).toEqual([
      'ashby.form.html', 'ashby.jobPosting.json', 'greenhouse.form.html', 'greenhouse.questions.json', 'lever.form.html',
    ]);
    for (const file of files) {
      const text = await readFile(`${fixturesDir}${file}`, 'utf8');
      expect(text, file).not.toMatch(/<script|<iframe|captcha|sitekey|nonce=|csrf|token|\bsecret\b|accountId|userId|set-cookie/i);
      expect(text.length, file).toBeLessThan(100_000);
    }
  });
});

describe('trimForm', () => {
  it('keeps the form, drops scripts, captcha, styles and hidden session values', async () => {
    const html = `<body><script>track()</script><form action="/apply">
      <style>.x{}</style><label for="n">Name</label><input id="n" name="name" style="color:red" onclick="x()">
      <input type="hidden" name="accountId" value="acct-1"><div class="g-recaptcha" data-sitekey="k"></div>
      <textarea name="g-recaptcha-response"></textarea><button>Submit application</button></form></body>`;
    const form = await trimForm(browser, html);
    expect(form).toContain('<input id="n" name="name">');
    expect(form).not.toMatch(/script|style|onclick|acct-1|recaptcha|sitekey/);
  });

  it('finds the form without a <form> tag from the fields and the Submit button', async () => {
    const html = `<body><nav>Jobs</nav><div id="app"><div data-field-path="a"><input name="a"></div>
      <button>Submit Application</button></div></body>`;
    expect(await trimForm(browser, html)).toMatch(/^<div id="app">.*Submit Application<\/button><\/div>$/s);
  });

  it('cuts long option lists and keeps only question keys in Lever card templates', async () => {
    const options = Array.from({ length: maxOptions + 5 }, (_, i) => `<option>o${i}</option>`).join('');
    const card = { id: 'c1', text: 'Card', secret: 's3cr3t', accountId: 'acct', fields0: [], fields: [
      { type: 'dropdown', text: 'Pick', required: true, id: 'f1', updatedByUserId: 'u1', options: Array(maxOptions + 5).fill({ text: 'x' }) },
    ] };
    const value = JSON.stringify(card).replaceAll('"', '&quot;');
    const form = await trimForm(browser, `<form><select name="s">${options}</select>
      <input type="hidden" name="cards[c1][baseTemplate]" value="${value}"><button>Submit</button></form>`);
    expect(form.match(/<option>/g)).toHaveLength(maxOptions);
    const kept = JSON.parse(/value="([^"]*)"/.exec(form)?.[1]?.replaceAll('&quot;', '"') ?? '{}') as typeof card;
    expect(Object.keys(kept)).toEqual(['id', 'text', 'fields']);
    expect(Object.keys(kept.fields[0] ?? {})).toEqual(['type', 'text', 'required', 'id', 'options']);
    expect(kept.fields[0]?.options).toHaveLength(maxOptions);
  });
});

describe('trimming API responses', () => {
  it('keeps Greenhouse questions without the description, and caps their options', () => {
    const values = Array.from({ length: maxOptions + 1 }, (_, i) => ({ label: `c${i}`, value: i }));
    const out = trimGreenhouseQuestions({ id: 1, content: '<p>About us</p>', metadata: [], questions: [{ fields: [{ values }] }] });
    expect(Object.keys(out)).toEqual(['id', 'questions']);
    expect((out.questions as { fields: { values: unknown[] }[] }[])[0]?.fields[0]?.values).toHaveLength(maxOptions);
  });

  it('keeps only the Ashby application form and surveys', () => {
    const out = trimAshbyPosting({ data: { jobPosting: { id: 'p', title: 'T', descriptionHtml: '<p/>', applicationForm: {}, surveyForms: [] } } });
    expect(out).toEqual({ data: { jobPosting: { id: 'p', title: 'T', applicationForm: {}, surveyForms: [] } } });
  });
});

const names = (html: string) => [...html.matchAll(/ name="([^"]+)"/g)].map((m) => m[1]).sort();

// Optional and local only: full recordings are gitignored (`npm run ats:record -w @callback/server`).
describe.each<AtsName>(['greenhouse', 'lever', 'ashby'])('saved %s recording', (ats) => {
  const har = `${recordingsDir}${ats}.har`;
  it.skipIf(!existsSync(har))('replays offline and still matches the committed fixture', async () => {
    const context = await browser.newContext();
    await context.routeFromHAR(har, { notFound: 'abort' });
    const page = await context.newPage();
    const fixture = await readFile(`${fixturesDir}${ats}.form.html`, 'utf8');
    const url = /<!-- (\S+) recorded/.exec(fixture)?.[1] ?? '';
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.locator('input:not([type=hidden])').first().waitFor({ timeout: 15_000 });
    const replayed = await trimForm(browser, await page.content());
    await context.close();
    expect(names(replayed)).toEqual(names(fixture));
  });
});
