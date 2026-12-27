import type { ApplyResult } from '@callback/shared';
import type { ApplyContext, ApplyOutcome, Ctx } from './context.js';
import { walkA } from './modeA.js';
import { walkB } from './modeB.js';

export type { ApplyContext, ApplyOutcome } from './context.js';

function walk(ctx: Ctx): Promise<ApplyOutcome> {
  switch (ctx.mode) {
    case 'A': return walkA(ctx);
    case 'B': return walkB(ctx);
    default: return Promise.resolve({ outcome: 'failed', error: `Mode ${ctx.mode} is not built yet` } as ApplyResult);
  }
}

/** Walks an application form in the given page and reports the outcome to Core. */
export async function runApply(input: ApplyContext): Promise<ApplyOutcome> {
  const ctx: Ctx = { ...input, report: (step, message) => input.core.progress(input.applicationId, step, message) };
  let outcome: ApplyOutcome;
  try {
    outcome = await walk(ctx);
  } catch (err) {
    outcome = { outcome: 'failed', error: err instanceof Error ? err.message.slice(0, 2000) : 'Unknown error' };
  }
  // A dry run leaves the application unfinished, and a submitted one must stay as it is.
  if (outcome.outcome !== 'dryRun' && outcome.outcome !== 'alreadySubmitted') {
    await ctx.core.result(ctx.applicationId, outcome);
  }
  return outcome;
}
