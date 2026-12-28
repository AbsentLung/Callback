import { type ApplyOutcome, type Ctx, handoffFor } from './context.js';
import { fillScreen } from './formFiller.js';
import { type FormQuestion, type Screen, readScreen } from './formReader.js';
import {
  advanceWaitMs, clickButton, isConfirmation, maxScreens, nextButton, submitButton, waitForScreen,
} from './screens.js';

// needsYou: required questions Core couldn't draft (null answers), which only the user can fill.
export type ScreenAnswers = { answers: Map<string, string>; needsYou: FormQuestion[] } | { stop: ApplyOutcome };

export type AutoWalkOptions = {
  answer(screen: Screen): Promise<ScreenAnswers>;
  // Some required questions have no draft at all ("Needs you").
  needsYou(questions: FormQuestion[]): Promise<ApplyOutcome>;
  // Other required fields left empty (say, a draft that isn't one of the options), so Next would be blocked.
  stuck(missing: FormQuestion[]): ApplyOutcome;
  // Null: submit on the final screen. Otherwise stop there with this outcome (the review pass).
  atFinal: ApplyOutcome | null;
};

async function submitAndConfirm(ctx: Ctx, screen: Screen): Promise<ApplyOutcome> {
  await ctx.report('submitting', 'Clicking Submit');
  await clickButton(ctx.page, submitButton);
  const next = await waitForScreen(ctx.page, screen.fingerprint, advanceWaitMs, true);
  if (!next) return { outcome: 'failed', error: 'Submit did not go through' };
  if (next.blocker) return { outcome: 'handoff', handoff: handoffFor[next.blocker] };
  if (next.errors.length) return { outcome: 'failed', error: `Submit was rejected: ${next.errors.join('; ')}`.slice(0, 2000) };
  if (isConfirmation(next)) return { outcome: 'submitted', appliedAt: new Date().toISOString() };
  return { outcome: 'failed', error: 'Unexpected screen after Submit' };
}

/** One screen with nobody watching the browser. Null means keep walking. */
async function stepAuto(ctx: Ctx, screen: Screen, opts: AutoWalkOptions): Promise<ApplyOutcome | null> {
  if (screen.blocker === 'login' || screen.blocker === 'unsupported') {
    return { outcome: 'handoff', handoff: handoffFor[screen.blocker] };
  }
  if (screen.questions.length === 0) return { outcome: 'failed', error: 'No application form on this page' };

  await ctx.report('reading', `Reading ${screen.questions.length} fields`);
  const result = await opts.answer(screen);
  if ('stop' in result) return result.stop;
  const unfilled = await fillScreen(ctx.page, screen.questions, result.answers, ctx.resumePath, ctx.coverLetterPath);
  await ctx.report('drafting', `Filled ${screen.questions.length - unfilled.length} of ${screen.questions.length} fields`);
  if (result.needsYou.length > 0) return opts.needsYou(result.needsYou);
  const missing = unfilled.filter((q) => q.required);
  if (missing.length > 0) return opts.stuck(missing);

  if (screen.isFinal) {
    if (opts.atFinal) return opts.atFinal;
    if (ctx.dryRun) {
      await ctx.report('submitting', 'Dry run: stopped before Submit');
      return { outcome: 'dryRun' };
    }
    // Never touch a CAPTCHA: leave it for the user to finish by hand.
    if (screen.blocker === 'captcha') return { outcome: 'handoff', handoff: 'login' };
    return submitAndConfirm(ctx, screen);
  }
  if (screen.blocker === 'captcha') return { outcome: 'handoff', handoff: 'login' };

  await clickButton(ctx.page, nextButton);
  const next = await waitForScreen(ctx.page, screen.fingerprint, advanceWaitMs, true);
  if (next && next.fingerprint !== screen.fingerprint) return null;
  const errors = next?.errors.join('; ') ?? 'no response';
  return { outcome: 'failed', error: `Next did not go through: ${errors}`.slice(0, 2000) };
}

export async function autoWalk(ctx: Ctx, opts: AutoWalkOptions): Promise<ApplyOutcome> {
  for (let i = 0; i < maxScreens; i += 1) {
    const stop = await stepAuto(ctx, await readScreen(ctx.page), opts);
    if (stop) return stop;
  }
  return { outcome: 'failed', error: `Gave up after ${maxScreens} screens` };
}
