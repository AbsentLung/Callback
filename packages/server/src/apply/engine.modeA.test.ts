import { describe, expect, it } from 'vitest';
import { MemoryCoreClient } from './coreClient.js';
import { type ApplyContext, runApply } from './engine.js';
import type { Variant } from './fakeAts/forms.js';
import { useFakeAts } from './fakeAts/testHarness.js';

const { h } = useFakeAts();

const drafts: [string, string][] = [
  ['First name', 'Joey'],
  ['Last name', 'B'],
  ['Email', 'joey@example.com'],
  ['Why do you want to work here?', 'Draft from the model.'],
  ['Years of professional experience', '6-9'],
  ['Are you authorized to work in the US?', 'Yes'],
  ['I agree to the privacy policy', 'Yes'],
];
const optional = ['Phone', 'How did you hear about us?', 'Desired salary'];

// What the user sends back from the review screen, one edit included.
const approved = [
  ...drafts.map(([question, answer]) => ({
    question, answer: question === 'Why do you want to work here?' ? 'Edited by Joey.' : answer,
  })),
  ...optional.map((question) => ({ question, answer: '' })),
];

function core(bank = drafts): MemoryCoreClient {
  return new MemoryCoreClient(new Map(bank.map(([q, answer]) => [q, { answer, source: 'llm', confidence: 'medium' }])));
}

/** Core after the user approved in review: answers saved in application_answers. */
function approvedCore(answers = approved): MemoryCoreClient {
  const c = core();
  c.approved = { appliedAt: null, answers };
  return c;
}

async function run(variant: Variant, c: MemoryCoreClient, over: Partial<ApplyContext> = {}) {
  const page = await h.browser.newPage();
  await page.goto(h.ats.applyUrl(variant));
  const outcome = await runApply({
    applicationId: 1, mode: 'A', page, core: c, resumePath: h.resumePath,
    dryRun: false, humanWaitMs: 1_000, ...over,
  });
  await page.close();
  return outcome;
}

describe('mode A review pass', () => {
  it('walks every screen with drafts, records the questions and stops before Submit', async () => {
    const before = h.ats.submissions.length;
    const c = core();
    expect(await run('standard', c)).toEqual({ outcome: 'awaitingApproval' });
    expect(c.drafted.map((screen) => screen.length)).toEqual([4, 4, 2]);
    expect(c.results).toEqual([{ outcome: 'awaitingApproval' }]);
    // Only a generated draft exists for the attestation, so the user has to tick it.
    expect(c.events.at(-1)).toEqual({
      step: 'waitingForYou', message: 'Answers are ready for you to review. Needs you: I agree to the privacy policy',
    });
    expect(h.ats.submissions.length).toBe(before);
  });

  it('stops for review where Core could not draft a required field (null), listing it as Needs you', async () => {
    const before = h.ats.submissions.length;
    const c = core();
    c.override('Why do you want to work here?', { answer: null, source: null, confidence: 'low' });
    expect(await run('standard', c)).toEqual({ outcome: 'awaitingApproval' });
    expect(c.drafted).toHaveLength(2);
    expect(c.results).toEqual([{ outcome: 'awaitingApproval' }]);
    expect(c.events.filter((e) => e.step === 'waitingForYou')).toEqual([{
      step: 'waitingForYou', message: 'Answers are ready for you to review. Needs you: Why do you want to work here?',
    }]);
    expect(h.ats.submissions.length).toBe(before);
  });

  it('leaves an attestation unticked when only a generated draft exists', async () => {
    const c = core();
    expect(await run('standard', c)).toEqual({ outcome: 'awaitingApproval' });
    expect(c.events.filter((e) => e.step === 'drafting').at(-1)?.message).toBe('Filled 0 of 2 fields');
  });

  it('hands off a login wall', async () => {
    expect(await run('login', core())).toEqual({ outcome: 'handoff', handoff: 'login' });
  });
});

describe('mode A after approval', () => {
  it('submits the approved answers word for word', async () => {
    const before = h.ats.submissions.length;
    const c = approvedCore();
    expect(await run('standard', c)).toMatchObject({ outcome: 'submitted' });
    expect(c.drafted).toEqual([]);
    expect(h.ats.submissions.slice(before)).toEqual([expect.objectContaining({
      answers: expect.objectContaining({ whyUs: 'Edited by Joey.', years: '6-9', consent: 'yes' }),
    })]);
  });

  it('stops before Submit in dry run', async () => {
    const before = h.ats.submissions.length;
    expect(await run('standard', approvedCore(), { dryRun: true })).toEqual({ outcome: 'dryRun' });
    expect(h.ats.submissions.length).toBe(before);
  });

  it('sends a question nobody approved back for review', async () => {
    const c = approvedCore(approved.filter((a) => a.question !== 'Desired salary'));
    expect(await run('standard', c)).toEqual({ outcome: 'awaitingApproval' });
    expect(c.drafted).toEqual([[{ question: 'Desired salary', required: false }]]);
  });

  it('hands off a CAPTCHA on the last screen without submitting', async () => {
    const before = h.ats.submissions.length;
    expect(await run('captcha', approvedCore())).toEqual({ outcome: 'handoff', handoff: 'login' });
    expect(h.ats.submissions.length).toBe(before);
  });

  it('does nothing for an application that was already submitted', async () => {
    const before = h.ats.submissions.length;
    const c = approvedCore();
    c.approved = { ...c.approved, appliedAt: '2026-12-20T10:00:00Z' };
    expect(await run('standard', c)).toEqual({ outcome: 'alreadySubmitted' });
    expect(c.drafted).toEqual([]);
    expect(c.results).toEqual([]);
    expect(h.ats.submissions.length).toBe(before);
  });
});
