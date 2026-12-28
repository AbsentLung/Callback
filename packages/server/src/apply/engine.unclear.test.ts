import type { ApplyStep, ApplyResult, Id } from '@callback/shared';
import { describe, expect, it } from 'vitest';
import { showsConfirmation } from './afterSubmit.js';
import { MemoryCoreClient } from './coreClient.js';
import { type ApplyContext, runApply } from './engine.js';
import { type AfterSubmit } from './fakeAts/server.js';
import { useFakeAts } from './fakeAts/testHarness.js';

const { h } = useFakeAts();

const bank = new Map([
  ['First name', 'Joey'], ['Last name', 'B'], ['Email', 'joey@example.com'],
  ['Why do you want to work here?', 'I use it daily.'], ['Years of professional experience', '6-9'],
  ['Are you authorized to work in the US?', 'Yes'], ['I agree to the privacy policy', 'Yes'],
].map(([q, answer]) => [q!, { answer: answer!, source: 'answerBank' as const, confidence: 'high' as const }]));

/** Core that can fail one progress step or every result, as a real one might. */
class FlakyCore extends MemoryCoreClient {
  failStep: ApplyStep | null = null;
  failResults = false;
  override async progress(id: Id, step: ApplyStep, message: string): Promise<void> {
    if (step === this.failStep) throw new Error('Core is down');
    return super.progress(id, step, message);
  }
  override async result(id: Id, result: ApplyResult): Promise<void> {
    if (this.failResults) throw new Error('Core is down');
    return super.result(id, result);
  }
}

async function apply(mode: 'B' | 'C', c = new FlakyCore(bank), over: Partial<ApplyContext> = {}) {
  const page = await h.browser.newPage();
  await page.goto(h.ats.applyUrl('standard'));
  const run = runApply({
    applicationId: 1, mode, page, core: c, resumePath: h.resumePath, dryRun: false, humanWaitMs: 5_000,
    autopilot: 'answeredOnly', confirmWaitMs: 1_500, ...over,
  }).catch((err: unknown) => err);
  return { page, run, core: c };
}

describe('after Submit, anything short of a confirmation is unclear (mode C)', { timeout: 20_000 }, () => {
  const cases: [AfterSubmit, string | RegExp][] = [
    ['blank', 'No confirmation showed after Submit'],
    ['serverError', 'No confirmation showed after Submit'],
    ['somethingWrong', 'No confirmation showed after Submit'],
    // Whether a read lands before the navigation starts is down to timing.
    ['stall', /^The page didn't (change|load) after Submit$/],
  ];
  for (const [after, reason] of cases) {
    it(`${after}: reports unclear, though the site did record it`, async () => {
      const before = h.ats.submissions.length;
      h.ats.afterSubmit = after;
      const { page, run, core } = await apply('C');
      const reported = { outcome: 'unclear', reason: typeof reason === 'string' ? reason : expect.stringMatching(reason) };
      expect(await run).toEqual(reported);
      expect(core.results).toEqual([reported]);
      expect(h.ats.submissions.length).toBe(before + 1);
      await page.close();
    });
  }

  it("confirms on the thank-you page even with the site's newsletter form on it", async () => {
    const { page, run } = await apply('C');
    expect(await run).toMatchObject({ outcome: 'submitted' });
    expect(await page.locator('#nl-email').count()).toBe(1);
    await page.close();
  });

  it("doesn't click Submit when Core can't save the submitting step", async () => {
    const before = h.ats.submissions.length;
    const c = new FlakyCore(bank);
    c.failStep = 'submitting';
    const { page, run } = await apply('C', c);
    expect(await run).toEqual({
      outcome: 'failed', error: "Could not tell Core before Submit, so it wasn't clicked: Core is down",
    });
    expect(h.ats.submissions.length).toBe(before);
    await page.close();
  });

  it('reports unclear when the browser is closed after the click', async () => {
    const before = h.ats.submissions.length;
    h.ats.afterSubmit = 'stall';
    const { page, run } = await apply('C');
    await expect.poll(() => h.ats.submissions.length, { timeout: 10_000 }).toBe(before + 1);
    await new Promise((r) => setTimeout(r, 300));
    await page.close();
    expect(await run).toMatchObject({ outcome: 'unclear' });
  });
});

describe('after Submit in mode B', { timeout: 20_000 }, () => {
  it('reports unclear when the user submits and the site shows "Something went wrong"', async () => {
    h.ats.afterSubmit = 'somethingWrong';
    const { page, run, core } = await apply('B');
    await expect.poll(() => core.events.at(-1)?.message, { timeout: 10_000 }).toContain('click Submit');
    await page.getByRole('button', { name: 'Submit application' }).click();
    expect(await run).toEqual({ outcome: 'unclear', reason: 'No confirmation showed after Submit' });
    await page.close();
  });

  it('reports unclear when the window is closed on the Submit screen', async () => {
    const { page, run, core } = await apply('B');
    await expect.poll(() => core.events.at(-1)?.message, { timeout: 10_000 }).toContain('click Submit');
    await page.close();
    expect(await run).toEqual({ outcome: 'unclear', reason: 'The browser window was closed on the Submit screen' });
  });
});

describe('showsConfirmation', () => {
  it("takes thank-you wording outside forms, or an ATS's confirmation URL; not a newsletter's thanks", async () => {
    const page = await h.browser.newPage();
    const shows = async (html: string) => { await page.setContent(html); return showsConfirmation(page); };
    expect(await shows('<h1>Thank you for applying to Acme!</h1>')).toBe(true);
    expect(await shows('<p>We have received your application.</p>')).toBe(true);
    expect(await shows('<h1>Application submitted</h1>')).toBe(true);
    expect(await shows('<h1>Something went wrong</h1>')).toBe(false);
    expect(await shows('')).toBe(false);
    expect(await shows('<form><p>Thanks for subscribing! Your application alerts are on.</p><input name="e"></form>')).toBe(false);
    expect(await shows('<h1>Thanks for your interest in Acme</h1><form><input name="q"></form>')).toBe(true);
    await page.route('https://job-boards.greenhouse.io/**', (r) => r.fulfill({ contentType: 'text/html', body: '<p>Done</p>' }));
    await page.route('https://jobs.lever.co/**', (r) => r.fulfill({ contentType: 'text/html', body: '<p>Done</p>' }));
    await page.goto('https://job-boards.greenhouse.io/acme/jobs/123/confirmation');
    expect(await showsConfirmation(page)).toBe(true);
    await page.goto('https://jobs.lever.co/acme/abc-123/thanks');
    expect(await showsConfirmation(page)).toBe(true);
    await page.goto('https://jobs.lever.co/acme/abc-123/apply');
    expect(await showsConfirmation(page)).toBe(false);
    await page.close();
  });
});

