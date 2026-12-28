import { type ApplyContext, type ApplyOutcome, type Ctx, settle } from './context.js';
import { walkA } from './modeA.js';
import { walkB } from './modeB.js';
import { walkC } from './modeC.js';
import { guardWrites } from './ats/writeGuard.js';
import { openForm } from './openForm.js';

export type { ApplyContext, ApplyOutcome } from './context.js';

function walk(ctx: Ctx): Promise<ApplyOutcome> {
  switch (ctx.mode) {
    case 'A': return walkA(ctx);
    case 'B': return walkB(ctx);
    case 'C': return walkC(ctx);
  }
}

/** Walks an application form in the given page and reports the outcome to Core. */
export async function runApply(input: ApplyContext): Promise<ApplyOutcome> {
  // On a real ATS a dry run must not send what it fills in (the worker installs this before the page loads).
  if (input.dryRun) await guardWrites(input.page.context());
  const ctx: Ctx = {
    ...input, attempt: input.attempt ?? { submitMayHaveGone: false },
    report: (step, message) => input.core.progress(input.applicationId, step, message),
  };
  let outcome: ApplyOutcome;
  try {
    outcome = (await openForm(ctx)) ?? (await walk(ctx));
  } catch (err) {
    outcome = { outcome: 'failed', error: err instanceof Error ? err.message.slice(0, 2000) : 'Unknown error' };
  }
  // Whatever broke when the browser closed under a cancel, the reason is the cancel.
  if (input.signal?.aborted) outcome = { outcome: 'failed', error: 'Cancelled' };
  outcome = settle(outcome, ctx.attempt);
  if (outcome.outcome !== 'alreadySubmitted') await ctx.core.result(ctx.applicationId, outcome);
  return outcome;
}
