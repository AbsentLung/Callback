import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { type Browser, type Page, chromium } from 'playwright';
import type { Variant } from './forms.js';
import { type FakeAts, startFakeAts } from './server.js';

export const contactAnswers = { firstName: 'Joey', lastName: 'B', email: 'joey@example.com' };
export const questionAnswers = { whyUs: 'I like the product.', years: '6-9', authorized: 'Yes' };

/** Starts the fake ATS and a headless browser for one test file. */
export function useFakeAts() {
  const h = {} as { ats: FakeAts; browser: Browser; resumePath: string; coverLetterPath: string };
  beforeAll(async () => {
    h.ats = await startFakeAts();
    h.browser = await chromium.launch();
    h.resumePath = join(tmpdir(), `callback-test-resume-${process.pid}.pdf`);
    await writeFile(h.resumePath, '%PDF-1.4 test resume');
    h.coverLetterPath = join(tmpdir(), `callback-test-cover-letter-${process.pid}.pdf`);
    await writeFile(h.coverLetterPath, '%PDF-1.4 test cover letter');
  });
  afterEach(() => { h.ats.afterSubmit = 'confirmation'; });
  afterAll(async () => {
    await h.browser.close();
    await h.ats.close();
  });

  /** Opens a page on the given step, with the earlier steps already completed over HTTP. */
  async function openStep(variant: Exclude<Variant, 'login'>, step: number): Promise<Page> {
    const html = await (await fetch(h.ats.applyUrl(variant))).text();
    // noForm keeps the session on its container rather than in a hidden input.
    const session = /(?:name="session" value|data-session)="([^"]+)"/.exec(html)?.[1] ?? '';
    const earlier = [
      { ...contactAnswers, resume: new File(['%PDF'], 'resume.pdf') },
      { ...questionAnswers, startDate: 'Immediately' },
    ];
    for (const [i, fields] of earlier.slice(0, step).entries()) {
      const form = new FormData();
      form.set('session', session);
      for (const [k, v] of Object.entries(fields)) form.set(k, v);
      await fetch(`${h.ats.url}/jobs/${variant}/apply/${i}`, { method: 'POST', body: form, redirect: 'manual' });
    }
    const page = await h.browser.newPage();
    await page.goto(`${h.ats.url}/jobs/${variant}/apply/${step}?session=${session}`);
    return page;
  }

  return { h, openStep };
}
