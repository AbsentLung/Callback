import type { Handoff } from '@callback/shared';
import { afterSubmit, readPageBefore, showsConfirmation } from './afterSubmit.js';
import { verdictOutcome } from './autoWalk.js';
import { type ApplyOutcome, type Ctx, handoffFor, unclear } from './context.js';
import { fillScreen } from './formFiller.js';
import { type Blocker, type Screen, readScreen } from './formReader.js';
import {
  advanceWaitMs, answersOf, clickButton, draftFor, maxScreens, needsYou, needsYouMessage, nextButton,
  waitForScreen,
} from './screens.js';

const blockerHelp: Record<Blocker, string> = {
  login: 'This site wants you to sign in. Sign in in the browser window and I will carry on.',
  captcha: 'There is a CAPTCHA. Please solve it in the browser window, then click Next or Submit.',
  unsupported: 'There is a field I cannot fill. Please fill it in the browser window, then click Next.',
};

/** Hands the browser to the user and waits for them to move to the next screen. */
async function waitForUser(ctx: Ctx, screen: Screen, message: string, onTimeout: ApplyOutcome): Promise<ApplyOutcome | null> {
  if (screen.isFinal) ctx.attempt.pageBefore = await readPageBefore(ctx.page);
  await ctx.report('waitingForYou', message);
  // On the final screen the user may click Submit at any point, and Apply can't see whether they did.
  if (screen.isFinal) ctx.attempt.submitMayHaveGone = true;
  const next = await waitForScreen(ctx.page, screen.fingerprint, ctx.humanWaitMs, screen.isFinal);
  if (next) return null;
  const closed = ctx.page.isClosed();
  if (screen.isFinal) return unclear(closed ? 'The browser window was closed on the Submit screen' : 'Timed out on the Submit screen');
  if (closed) return { outcome: 'failed', error: 'The browser window was closed' };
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
  if (screen.isFinal) return waitForUser(ctx, screen, 'Everything is filled in. Check it and click Submit.', unclear('Timed out on the Submit screen'));

  await clickButton(ctx.page, nextButton);
  const next = await waitForScreen(ctx.page, screen.fingerprint, advanceWaitMs, true);
  if (next && next.fingerprint !== screen.fingerprint) return null;
  return waitForUser(ctx, screen, 'Next did not go through. Please fix the form and click Next.', handoff('newQuestions'));
}

export async function walkB(ctx: Ctx): Promise<ApplyOutcome> {
  for (let i = 0; i < maxScreens; i += 1) {
    const screen = await readScreen(ctx.page);
    const before = await readPageBefore(ctx.page);
    const stop = await stepB(ctx, screen);
    if (stop) return stop;
    if (screen.isFinal) {
      // The user left the final screen. Rejected or blocked: they're fixing it, so keep walking.
      const asShown = ctx.attempt.pageBefore ?? before;
      const outcome = verdictOutcome(ctx, await afterSubmit(ctx.page, screen, asShown, ctx.confirmWaitMs ?? advanceWaitMs));
      if (outcome.outcome === 'submitted' || outcome.outcome === 'unclear') return outcome;
      continue;
    }
    // A site may submit on what looked like Next.
    const now = await readScreen(ctx.page);
    if (now.questions.length === 0 && !now.errors.length && (await showsConfirmation(ctx.page, before))) {
      return { outcome: 'submitted', appliedAt: new Date().toISOString() };
    }
  }
  return { outcome: 'failed', error: `Gave up after ${maxScreens} screens` };
}
