import type { Page } from 'playwright';
import type { ApplyMode, ApplyResult, Handoff, Id } from '@callback/shared';
import { guardAttestation } from './attestations.js';
import type { CoreClient } from './coreClient.js';
import { fillScreen } from './formFiller.js';
import { type Blocker, type FormQuestion, type Screen, readScreen } from './formReader.js';

export type ApplyContext = {
  applicationId: Id;
  mode: ApplyMode;
  page: Page;
  core: CoreClient;
  resumePath: string;
  dryRun: boolean;
  // Mode B: how long to wait for the user to act in the browser before giving up.
  humanWaitMs: number;
};

export type ApplyOutcome = { outcome: 'dryRun' } | ApplyResult;

const maxScreens = 25;
const advanceWaitMs = 10_000;
const pollMs = 200;

// Q39 groups CAPTCHAs with login walls in the finish-by-hand list.
const handoffFor: Record<Blocker, Handoff> = { login: 'login', captcha: 'login', unsupported: 'unsupported' };

const blockerHelp: Record<Blocker, string> = {
  login: 'This site wants you to sign in. Sign in in the browser window and I will carry on.',
  captcha: 'There is a CAPTCHA. Please solve it in the browser window, then click Next or Submit.',
  unsupported: 'There is a field I cannot fill. Please fill it in the browser window, then click Next.',
};

/** Polls until the screen changes (or, with stopOnErrors, shows errors). Null if it never does. */
async function waitForScreen(page: Page, from: string, timeoutMs: number, stopOnErrors: boolean) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline && !page.isClosed()) {
    // Reads fail while the page is mid-navigation; just try again.
    const screen = await readScreen(page).catch(() => null);
    if (screen && (screen.fingerprint !== from || (stopOnErrors && screen.errors.length > 0))) return screen;
    await new Promise((r) => setTimeout(r, pollMs));
  }
  return null;
}

async function draftFor(ctx: ApplyContext, questions: FormQuestion[]): Promise<Map<string, string>> {
  const askable = questions.filter((q) => q.kind !== 'file');
  if (askable.length === 0) return new Map();
  const drafts = await ctx.core.draftAnswers(ctx.applicationId, askable.map((q) => ({
    question: q.label, ...(q.options.length ? { options: q.options } : {}),
  })));
  return new Map(askable.map((q, i) => {
    const d = drafts[i];
    return [q.name, d ? guardAttestation(q, d).answer : ''];
  }));
}

async function clickButton(page: Page, name: RegExp): Promise<void> {
  await page.locator('form').getByRole('button', { name }).first().click();
}

type Ctx = ApplyContext & { report(step: string, message: string): Promise<void> };

/** Mode B hands the browser to the user and waits for them to move to the next screen. */
async function waitForUser(ctx: Ctx, screen: Screen, message: string, onTimeout: ApplyOutcome): Promise<ApplyOutcome | null> {
  await ctx.report('yourTurn', message);
  const next = await waitForScreen(ctx.page, screen.fingerprint, ctx.humanWaitMs, false);
  if (next) return null;
  if (ctx.page.isClosed()) return { outcome: 'failed', error: 'The browser window was closed' };
  return onTimeout;
}

const handoff = (h: Handoff): ApplyOutcome => ({ outcome: 'handoff', handoff: h });

function isConfirmation(screen: Screen): boolean {
  return screen.questions.length === 0 && !screen.blocker && screen.errors.length === 0;
}

async function walk(ctx: Ctx): Promise<ApplyOutcome> {
  for (let i = 0; i < maxScreens; i += 1) {
    const screen = await readScreen(ctx.page);
    if (screen.blocker === 'login') {
      const stop = await waitForUser(ctx, screen, blockerHelp.login, handoff('login'));
      if (stop) return stop;
      continue;
    }
    if (screen.questions.length === 0) return { outcome: 'failed', error: 'No application form on this page' };

    const unfilled = await fillScreen(ctx.page, screen.questions, await draftFor(ctx, screen.questions), ctx.resumePath);
    const missing = unfilled.filter((q) => q.required);
    await ctx.report('filled', `Filled ${screen.questions.length - unfilled.length} of ${screen.questions.length} fields`);

    if (screen.isFinal && ctx.dryRun) {
      await ctx.report('dryRun', 'Dry run: stopped before Submit');
      return { outcome: 'dryRun' };
    }
    if (screen.blocker) {
      const stop = await waitForUser(ctx, screen, blockerHelp[screen.blocker], handoff(handoffFor[screen.blocker]));
      if (stop) return stop;
    } else if (missing.length > 0) {
      const labels = missing.map((q) => q.label).join('; ');
      const stop = await waitForUser(ctx, screen, `Please answer: ${labels}. Then click Next.`, handoff('newQuestions'));
      if (stop) return stop;
    } else if (screen.isFinal) {
      // In mode B the user clicks the final Submit.
      const stop = await waitForUser(ctx, screen, 'Everything is filled in. Check it and click Submit.', {
        outcome: 'failed', error: 'Timed out waiting for you to Submit',
      });
      if (stop) return stop;
    } else {
      await clickButton(ctx.page, /next|continue/i);
      const next = await waitForScreen(ctx.page, screen.fingerprint, advanceWaitMs, true);
      if (!next || next.fingerprint === screen.fingerprint) {
        const stop = await waitForUser(ctx, screen, 'Next did not go through. Please fix the form and click Next.', handoff('newQuestions'));
        if (stop) return stop;
      }
    }
    if (isConfirmation(await readScreen(ctx.page))) return { outcome: 'submitted', appliedAt: new Date().toISOString() };
  }
  return { outcome: 'failed', error: `Gave up after ${maxScreens} screens` };
}

/** Walks an application form in the given page and reports the outcome to Core. */
export async function runApply(input: ApplyContext): Promise<ApplyOutcome> {
  const ctx: Ctx = { ...input, report: (step, message) => input.core.progress(input.applicationId, step, message) };
  if (ctx.mode !== 'B') {
    const outcome: ApplyResult = { outcome: 'failed', error: `Mode ${ctx.mode} is not built yet` };
    await ctx.core.result(ctx.applicationId, outcome);
    return outcome;
  }
  let outcome: ApplyOutcome;
  try {
    outcome = await walk(ctx);
  } catch (err) {
    outcome = { outcome: 'failed', error: err instanceof Error ? err.message.slice(0, 2000) : 'Unknown error' };
  }
  if (outcome.outcome !== 'dryRun') await ctx.core.result(ctx.applicationId, outcome);
  return outcome;
}
