import { describe, expect, it } from 'vitest';
import { MemoryCoreClient } from './coreClient.js';
import { runApply } from './engine.js';
import type { PostingKind } from './fakeAts/render.js';
import { useFakeAts } from './fakeAts/testHarness.js';
import { sameSite } from './openForm.js';

const { h } = useFakeAts();

const known = [
  'First name', 'Last name', 'Email', 'Why do you want to work here?',
  'Years of professional experience', 'Are you authorized to work in the US?', 'I agree to the privacy policy',
];
const answers: Record<string, string> = { Email: 'joey@example.com', 'Years of professional experience': '6-9', 'Are you authorized to work in the US?': 'Yes', 'I agree to the privacy policy': 'Yes' };

async function runFrom(kind: PostingKind) {
  const c = new MemoryCoreClient(new Map(known.map((q) => [q, { answer: answers[q] ?? 'Known.', source: 'answerBank', confidence: 'high' }])));
  const page = await h.browser.newPage();
  await page.goto(h.ats.postingUrl(kind));
  const outcome = await runApply({
    applicationId: 1, mode: 'C', page, core: c, resumePath: h.resumePath, dryRun: true, humanWaitMs: 1_000,
  });
  const url = page.url();
  await page.close();
  return { outcome, url, c };
}

describe('sameSite', () => {
  it('matches subdomains of one site and rejects other sites and schemes', () => {
    expect(sameSite(new URL('https://jobs.acme.com/a'), new URL('https://boards.acme.com/b'))).toBe(true);
    expect(sameSite(new URL('https://jobs.other.com/a'), new URL('https://acme.com/b'))).toBe(false);
    expect(sameSite(new URL('javascript:alert(1)'), new URL('https://acme.com/'))).toBe(false);
  });
});

describe('opening the form from a job page', () => {
  it('follows an Apply link, ignoring look-alikes such as "Applying tips"', async () => {
    const { outcome, c } = await runFrom('link');
    expect(outcome).toEqual({ outcome: 'dryRun' });
    expect(c.events[0]).toEqual({ step: 'opening', message: 'Clicking Apply on the job page' });
  });

  it('clicks an Apply now button', async () => {
    expect((await runFrom('button')).outcome).toEqual({ outcome: 'dryRun' });
  });

  it('never leaves the site: an off-site Apply link is unsupported', async () => {
    const { outcome, url } = await runFrom('external');
    expect(outcome).toEqual({ outcome: 'handoff', handoff: 'unsupported' });
    expect(url).toBe(h.ats.postingUrl('external'));
  });

  it('clicks Apply at most once', async () => {
    const { outcome, url, c } = await runFrom('chain');
    expect(outcome).toEqual({ outcome: 'handoff', handoff: 'unsupported' });
    expect(url).toBe(h.ats.postingUrl('link'));
    expect(c.events.filter((e) => e.step === 'opening')).toHaveLength(1);
  });

  it('hands off a page with no form and no Apply control', async () => {
    expect((await runFrom('none')).outcome).toEqual({ outcome: 'handoff', handoff: 'unsupported' });
  });
});
