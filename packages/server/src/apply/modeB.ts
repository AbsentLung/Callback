import type { Handoff } from '@callback/shared';
import { type ApplyOutcome, type Ctx, handoffFor } from './context.js';
import { fillScreen } from './formFiller.js';
import { type Blocker, type Screen, readScreen } from './formReader.js';
import {
  advanceWaitMs, answersOf, clickButton, draftFor, isConfirmation, maxScreens, needsYou, needsYouMessage, nextButton,
  waitForScreen,
} from './screens.js';

const blockerHelp: Record<Blocker, string> = {
  login: 'This site wants you to sign in. Sign in in the browser window and I will carry on.',
  captcha: 'There is a CAPTCHA. Please solve it in the browser window, then click Next or Submit.',
  unsupported: 'There is a field I cannot fill. Please fill it in the browser window, then click Next.',
};

/** Hands the browser to the user and waits for them to move to the next screen. */
async function waitForUser(ctx: Ctx, screen: Screen, message: string, onTimeout: ApplyOutcome): Promise<ApplyOutcome | null> {
  await ctx.report('waitingForYou', message);
  const next = await waitForScreen(ctx.page, screen.fingerprint, ctx.humanWaitMs, false);
  if (next) return null;
  if (ctx.page.isClosed()) return { outcome: 'failed', error: 'The browser window was closed' };
  return onTimeout;
}

const handoff = (h: Handoff): ApplyOutcome => ({ outcome: 'handoff', handoff: h });

/** One screen: fill it, then either click Next or wait for the user. Null means keep walking. */
async function stepB(ctx: Ctx, screen: Screen): Promise<ApplyOutcome | null> {
  if (screen.blocker === 'login') return waitForUser(ctx, screen, blockerHelp.login, handoff('login'));
  if (screen.questions.length === 0) return { outcome: 'failed', error: 'No application form on this page' };

  await ctx.report('reading', `Reading ${screen.questions.length} fields`);
  const drafts = await draftFor(ctx, screen.questions);
  const unfilled = await fillScreen(ctx.page, screen.questions, answersOf(drafts), ctx.resumePath, ctx.coverLetterPath);
  // Null drafts plus anything else that didn't fit (say, a draft that isn't one of the options).
  const missing = unfilled.filter((q) => q.required);
  const forYou = needsYou(screen.questions, drafts);
  await ctx.report('drafting', `Filled ${screen.questions.length - unfilled.length} of ${screen.questions.length} fields`);

  if (screen.isFinal && ctx.dryRun) {
    const left = forYou.length ? ` (${needsYouMessage(forYou)})` : '';
    await ctx.report('submitting', `Dry run: stopped before Submit${left}`);
    return { outcome: 'dryRun' };
  }
  if (screen.blocker) {
    return waitForUser(ctx, screen, blockerHelp[screen.blocker], handoff(handoffFor[screen.blocker]));
  }
  if (missing.length > 0) {
    return waitForUser(ctx, screen, `Fill these in the browser, then click Next. ${needsYouMessage(missing)}`, handoff('newQuestions'));
  }
  // In mode B the user clicks the final Submit.
  if (screen.isFinal) {
    return waitForUser(ctx, screen, 'Everything is filled in. Check it and click Submit.', {
      outcome: 'failed', error: 'Timed out waiting for you to Submit',
    });
  }

  await clickButton(ctx.page, nextButton);
  const next = await waitForScreen(ctx.page, screen.fingerprint, advanceWaitMs, true);
  if (next && next.fingerprint !== screen.fingerprint) return null;
  return waitForUser(ctx, screen, 'Next did not go through. Please fix the form and click Next.', handoff('newQuestions'));
}

export async function walkB(ctx: Ctx): Promise<ApplyOutcome> {
  for (let i = 0; i < maxScreens; i += 1) {
    const stop = await stepB(ctx, await readScreen(ctx.page));
    if (stop) return stop;
    if (isConfirmation(await readScreen(ctx.page))) return { outcome: 'submitted', appliedAt: new Date().toISOString() };
  }
  return { outcome: 'failed', error: `Gave up after ${maxScreens} screens` };
}
