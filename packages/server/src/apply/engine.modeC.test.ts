import { describe, expect, it } from 'vitest';
import { type DraftAnswer, MemoryCoreClient } from './coreClient.js';
import { type ApplyContext, runApply } from './engine.js';
import type { Variant } from './fakeAts/forms.js';
import { useFakeAts } from './fakeAts/testHarness.js';
import { acceptable } from './modeC.js';

const { h } = useFakeAts();

type Draft = Omit<DraftAnswer, 'question'>;
const bank = (answer: string): Draft => ({ answer, source: 'answerBank', confidence: 'high' });
const llm = (answer: string, confidence: Draft['confidence']): Draft => ({ answer, source: 'llm', confidence });

const known: [string, Draft][] = [
  ['First name', bank('Joey')],
  ['Last name', bank('B')],
  ['Email', bank('joey@example.com')],
  ['Years of professional experience', bank('6-9')],
  ['Are you authorized to work in the US?', bank('Yes')],
  ['I agree to the privacy policy', bank('Yes')],
];

function core(whyUs: Draft, extra: [string, Draft][] = []): MemoryCoreClient {
  return new MemoryCoreClient(new Map([...known, ['Why do you want to work here?', whyUs], ...extra]));
}

async function run(variant: Variant, c: MemoryCoreClient, over: Partial<ApplyContext> = {}) {
  const page = await h.browser.newPage();
  await page.goto(h.ats.applyUrl(variant));
  const outcome = await runApply({
    applicationId: 1, mode: 'C', page, core: c, resumePath: h.resumePath,
    dryRun: false, humanWaitMs: 1_000, autopilot: 'answeredOnly', ...over,
  });
  await page.close();
  return outcome;
}

describe('acceptable', () => {
  it('takes answer bank answers at either level and medium drafts only when confident', () => {
    expect(acceptable({ question: 'q', ...bank('a') }, 'answeredOnly')).toBe(true);
    expect(acceptable({ question: 'q', ...llm('a', 'high') }, 'answeredOnly')).toBe(false);
    expect(acceptable({ question: 'q', ...llm('a', 'medium') }, 'confident')).toBe(true);
    expect(acceptable({ question: 'q', ...llm('a', 'low') }, 'confident')).toBe(false);
    expect(acceptable({ question: 'q', answer: null, source: null, confidence: 'low' }, 'confident')).toBe(false);
  });
});

describe('mode C', () => {
  it('submits on its own when every required answer is already known', async () => {
    const before = h.ats.submissions.length;
    expect(await run('standard', core(bank('I use it daily.')))).toMatchObject({ outcome: 'submitted' });
    expect(h.ats.submissions.slice(before)).toEqual([expect.objectContaining({
      answers: expect.objectContaining({ whyUs: 'I use it daily.' }),
    })]);
  });

  it('with answeredOnly, sends a generated required answer to finish by hand', async () => {
    const before = h.ats.submissions.length;
    const c = core(llm('Generated.', 'high'));
    expect(await run('standard', c)).toEqual({ outcome: 'handoff', handoff: 'newQuestions' });
    expect(c.results).toEqual([{ outcome: 'handoff', handoff: 'newQuestions' }]);
    expect(h.ats.submissions.length).toBe(before);
  });

  it('with confident, uses a medium draft but leaves a low optional one blank', async () => {
    const before = h.ats.submissions.length;
    const c = core(llm('From my story bank.', 'medium'), [['How did you hear about us?', llm('A friend', 'low')]]);
    expect(await run('standard', c, { autopilot: 'confident' })).toMatchObject({ outcome: 'submitted' });
    expect(h.ats.submissions.slice(before)[0]?.answers).toMatchObject({ whyUs: 'From my story bank.', referral: '' });
  });

  it('with confident, still hands off a low-confidence required answer', async () => {
    expect(await run('standard', core(llm('Unsure.', 'low')), { autopilot: 'confident' }))
      .toEqual({ outcome: 'handoff', handoff: 'newQuestions' });
  });

  it('with confident, never certifies from a generated draft, even a high one', async () => {
    const before = h.ats.submissions.length;
    const c = core(bank('Known.'));
    c.override('I agree to the privacy policy', llm('Yes', 'high'));
    expect(await run('standard', c, { autopilot: 'confident' })).toEqual({ outcome: 'handoff', handoff: 'newQuestions' });
    expect(h.ats.submissions.length).toBe(before);
  });

  it('hands off a required question Core could not answer (null draft), even when confident', async () => {
    const before = h.ats.submissions.length;
    const c = core({ answer: null, source: null, confidence: 'low' });
    expect(await run('standard', c, { autopilot: 'confident' })).toEqual({ outcome: 'handoff', handoff: 'newQuestions' });
    expect(c.results).toEqual([{ outcome: 'handoff', handoff: 'newQuestions' }]);
    expect(c.events.at(-1)).toEqual({
      step: 'waitingForYou', message: 'Finish this one by hand. Needs you: Why do you want to work here?',
    });
    expect(h.ats.submissions.length).toBe(before);
  });

  it('leaves an optional null draft blank and still submits', async () => {
    const before = h.ats.submissions.length;
    const c = core(bank('Known.'), [['How did you hear about us?', { answer: null, source: null, confidence: 'low' }]]);
    expect(await run('standard', c, { autopilot: 'confident' })).toMatchObject({ outcome: 'submitted' });
    expect(h.ats.submissions.slice(before)[0]?.answers).toMatchObject({ referral: '' });
  });

  it('defaults to answeredOnly when no autopilot level is given', async () => {
    expect(await run('standard', core(llm('Generated.', 'medium')), { autopilot: undefined }))
      .toEqual({ outcome: 'handoff', handoff: 'newQuestions' });
  });

  it('submits a form with no <form> tag whose fields have only an id', async () => {
    const before = h.ats.submissions.length;
    expect(await run('noForm', core(bank('Known.')))).toMatchObject({ outcome: 'submitted' });
    const [sent] = h.ats.submissions.slice(before);
    expect(sent?.answers).toMatchObject({ firstName: 'Joey', email: 'joey@example.com', whyUs: 'Known.', years: '6-9', consent: 'yes' });
    expect(sent?.resumeFileName).toMatch(/^callback-test-resume-\d+\.pdf$/);
  });

  describe('custom dropdowns and Yes/No buttons (stand-ins copied from the recordings)', () => {
    const widgets = (country: string): [string, Draft][] => [
      ['What is your current country of residence?', bank(country)],
      ['Where do you plan on working from?', bank('New York City')],
      ['Can you work from our office five days a week?', bank('Yes')],
    ];

    it('opens the dropdown for its options, picks from its own list, and submits', async () => {
      const before = h.ats.submissions.length;
      const c = core(bank('Known.'), widgets('United Kingdom'));
      expect(await run('widgets', c)).toMatchObject({ outcome: 'submitted' });
      expect(h.ats.submissions.slice(before)[0]?.answers).toMatchObject({
        country: 'United Kingdom', location: 'New York City, New York, United States', onsite: 'Yes',
      });
      // Core saw the dropdown's own options, none of the hidden phone-country ones.
      expect(c.drafted[1]).toEqual([
        expect.objectContaining({ question: 'What is your current country of residence?',
          options: ['Canada', 'Germany', 'Netherlands', 'New Zealand', 'United Kingdom', 'United States'] }),
        // An autocomplete lists nothing until typed into, so Core drafts free text.
        expect.not.objectContaining({ options: expect.anything() }),
        expect.objectContaining({ question: 'Can you work from our office five days a week?', options: ['Yes', 'No'] }),
      ]);
    });

    it('hands off when the answer is not one of the dropdown options', async () => {
      const before = h.ats.submissions.length;
      expect(await run('widgets', core(bank('Known.'), widgets('France'))))
        .toEqual({ outcome: 'handoff', handoff: 'newQuestions' });
      expect(h.ats.submissions.length).toBe(before);
    });
  });

  it('stops before Submit in dry run', async () => {
    const before = h.ats.submissions.length;
    const c = core(bank('Known.'));
    expect(await run('standard', c, { dryRun: true })).toEqual({ outcome: 'dryRun' });
    expect(c.results).toEqual([{ outcome: 'dryRun' }]);
    expect(h.ats.submissions.length).toBe(before);
  });

  it('never pauses: CAPTCHA, login and unsupported fields go to finish by hand', async () => {
    const before = h.ats.submissions.length;
    expect(await run('captcha', core(bank('Known.')))).toEqual({ outcome: 'handoff', handoff: 'login' });
    expect(await run('login', core(bank('Known.')))).toEqual({ outcome: 'handoff', handoff: 'login' });
    expect(await run('unsupported', core(bank('Known.')))).toEqual({ outcome: 'handoff', handoff: 'unsupported' });
    expect(h.ats.submissions.length).toBe(before);
  });
});
