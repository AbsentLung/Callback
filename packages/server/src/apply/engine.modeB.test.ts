import { describe, expect, it } from 'vitest';
import type { Page } from 'playwright';
import { MemoryCoreClient } from './coreClient.js';
import { type ApplyContext, runApply } from './engine.js';
import type { Variant } from './fakeAts/forms.js';
import { isGuarded } from './ats/writeGuard.js';
import { useFakeAts } from './fakeAts/testHarness.js';

const { h } = useFakeAts();

const fullBank: [string, string][] = [
  ['First name', 'Joey'],
  ['Last name', 'B'],
  ['Email', 'joey@example.com'],
  ['Why do you want to work here?', 'I have used your product for two years.'],
  ['Years of professional experience', '6-9'],
  ['Are you authorized to work in the US?', 'Yes'],
  ['I agree to the privacy policy', 'Yes'],
];

function core(bank = fullBank): MemoryCoreClient {
  return new MemoryCoreClient(new Map(bank.map(([q, answer]) => [q, { answer, source: 'answerBank', confidence: 'high' }])));
}

async function start(variant: Variant, c: MemoryCoreClient, over: Partial<ApplyContext> = {}) {
  const page = await h.browser.newPage();
  await page.goto(h.ats.applyUrl(variant));
  const run = runApply({
    applicationId: 1, mode: 'B', page, core: c, resumePath: h.resumePath,
    dryRun: true, humanWaitMs: 20_000, ...over,
  });
  return { page, run };
}

/** Waits until the engine asks the user to act, as the person watching the browser would. */
async function yourTurn(c: MemoryCoreClient, count = 1): Promise<void> {
  await expect.poll(() => c.events.filter((e) => e.step === 'waitingForYou').length, { timeout: 15_000 }).toBe(count);
}

async function closeAll(page: Page) {
  if (!page.isClosed()) await page.close();
}

describe('mode B', () => {
  it('fills every screen and stops before Submit in dry run', async () => {
    const before = h.ats.submissions.length;
    const c = core();
    const { page, run } = await start('standard', c);
    expect(await run).toEqual({ outcome: 'dryRun' });
    expect(h.ats.submissions.length).toBe(before);
    // The guard is on, and the local fake ATS still walks every screen under it.
    expect(isGuarded(page.context())).toBe(true);
    // Core ends the attempt; appliedAt stays null.
    expect(c.results).toEqual([{ outcome: 'dryRun' }]);
    expect(c.events.map((e) => e.step)).toEqual([
      'reading', 'drafting', 'reading', 'drafting', 'reading', 'drafting', 'submitting',
    ]);
    expect(c.events.at(-1)?.message).toBe('Dry run: stopped before Submit');
    expect(c.drafted[1]).toContainEqual({ question: 'Years of professional experience', required: true, options: ['0-2', '3-5', '6-9', '10+'] });
    await closeAll(page);
  });

  it('walks a form with no <form> tag to the last screen in dry run', async () => {
    const c = core();
    const { page, run } = await start('noForm', c);
    expect(await run).toEqual({ outcome: 'dryRun' });
    expect(c.events.filter((e) => e.step === 'reading')).toHaveLength(3);
    expect(c.events.filter((e) => e.step === 'waitingForYou')).toEqual([]);
    await closeAll(page);
  });

  it('fills the stand-in dropdowns and Yes/No buttons without stopping', async () => {
    const c = core([...fullBank,
      ['What is your current country of residence?', 'Canada'],
      ['Where do you plan on working from?', 'London, United Kingdom'],
      ['Can you work from our office five days a week?', 'No']]);
    const { page, run } = await start('widgets', c);
    expect(await run).toEqual({ outcome: 'dryRun' });
    expect(c.events.filter((e) => e.step === 'drafting').map((e) => e.message)).toContain('Filled 3 of 3 fields');
    expect(c.events.filter((e) => e.step === 'waitingForYou')).toEqual([]);
    await closeAll(page);
  });

  it('with dry run off, waits on the last screen for the user to click Submit', async () => {
    const before = h.ats.submissions.length;
    const c = core();
    const { page, run } = await start('standard', c, { dryRun: false });
    await yourTurn(c);
    expect(h.ats.submissions.length).toBe(before);
    expect(isGuarded(page.context())).toBe(false);
    await page.getByRole('button', { name: 'Submit application' }).click();
    expect(await run).toMatchObject({ outcome: 'submitted' });
    expect(h.ats.submissions.length).toBe(before + 1);
    expect(c.results).toEqual([expect.objectContaining({ outcome: 'submitted' })]);
    await closeAll(page);
  });

  it('reports unclear, not failed, when the Submit screen times out: the user may have clicked it', async () => {
    const c = core();
    const { page, run } = await start('standard', c, { dryRun: false, humanWaitMs: 500 });
    expect(await run).toEqual({ outcome: 'unclear', reason: 'Timed out on the Submit screen' });
    await closeAll(page);
  });

  it('never ticks an attestation from a generated draft; the user ticks it', async () => {
    const before = h.ats.submissions.length;
    const c = core();
    c.override('I agree to the privacy policy', { answer: 'Yes', source: 'llm', confidence: 'high' });
    const { page, run } = await start('standard', c, { dryRun: false });
    await yourTurn(c);
    expect(c.events.at(-1)?.message).toContain('I agree to the privacy policy');
    expect(await page.getByLabel('I agree to the privacy policy').isChecked()).toBe(false);
    await page.getByLabel('I agree to the privacy policy').check();
    await page.getByRole('button', { name: 'Submit application' }).click();
    expect(await run).toMatchObject({ outcome: 'submitted' });
    expect(h.ats.submissions.length).toBe(before + 1);
    await closeAll(page);
  });

  it('waits for the user on a required question Core could not answer (null draft), then carries on', async () => {
    const c = core();
    c.override('Why do you want to work here?', { answer: null, source: null, confidence: 'low' });
    const { page, run } = await start('standard', c);
    await yourTurn(c);
    expect(c.events.at(-1)?.message)
      .toBe('Fill these in the browser, then click Next. Needs you: Why do you want to work here?');
    expect(await page.getByLabel('Why do you want to work here?').inputValue()).toBe('');
    await page.getByLabel('Why do you want to work here?').fill('Typed by me.');
    await page.getByRole('button', { name: 'Next' }).click();
    expect(await run).toEqual({ outcome: 'dryRun' });
    expect(c.results).toEqual([{ outcome: 'dryRun' }]);
    await closeAll(page);
  });

  it('leaves an optional null draft blank without stopping', async () => {
    const c = core([...fullBank, ['How did you hear about us?', 'unused']]);
    c.override('How did you hear about us?', { answer: null, source: null, confidence: 'low' });
    const { page, run } = await start('standard', c);
    expect(await run).toEqual({ outcome: 'dryRun' });
    expect(c.events.filter((e) => e.step === 'waitingForYou')).toEqual([]);
    await closeAll(page);
  });

  it('hands an unsupported control to the user', async () => {
    const c = core();
    const { page, run } = await start('unsupported', c);
    await yourTurn(c);
    await page.getByRole('option', { name: 'In 2 weeks' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    expect(await run).toEqual({ outcome: 'dryRun' });
    await closeAll(page);
  });

  it('hands off to login when nobody signs in in time', async () => {
    const c = core();
    const { page, run } = await start('login', c, { humanWaitMs: 500 });
    expect(await run).toEqual({ outcome: 'handoff', handoff: 'login' });
    expect(c.results).toEqual([{ outcome: 'handoff', handoff: 'login' }]);
    await closeAll(page);
  });

  it('waits on a CAPTCHA screen without touching it when dry run is off', async () => {
    const before = h.ats.submissions.length;
    const c = core();
    const { page, run } = await start('captcha', c, { dryRun: false, humanWaitMs: 1_000 });
    await yourTurn(c);
    expect(c.events.at(-1)?.message).toContain('CAPTCHA');
    // It is the Submit screen: the user may have solved it and clicked Submit, so a retry must wait for them.
    expect(await run).toEqual({ outcome: 'unclear', reason: 'Timed out on the Submit screen' });
    expect(h.ats.submissions.length).toBe(before);
    await closeAll(page);
  });

  it('fails cleanly when the user closes the window', async () => {
    const c = core(fullBank.filter(([q]) => q !== 'Email'));
    const { page, run } = await start('standard', c);
    await yourTurn(c);
    await page.close();
    expect(await run).toEqual({ outcome: 'failed', error: 'The browser window was closed' });
  });
});
