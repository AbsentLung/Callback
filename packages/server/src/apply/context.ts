import type { Page } from 'playwright';
import type { ApplyMode, ApplyResult, ApplyStep, Autopilot, Handoff, Id } from '@callback/shared';
import type { CoreClient } from './coreClient.js';
import type { PageBefore } from './afterSubmit.js';
import type { Blocker } from './formReader.js';

export type ApplyContext = {
  applicationId: Id;
  mode: ApplyMode;
  page: Page;
  core: CoreClient;
  resumePath: string;
  // This attempt's cover letter, if the user attached one.
  coverLetterPath?: string | null;
  dryRun: boolean;
  // Mode B: how long to wait for the user to act in the browser before giving up.
  humanWaitMs: number;
  // Aborted when the user cancels; the worker then closes the browser.
  signal?: AbortSignal;
  // Mode C: the user's autopilot bar; unset means the stricter answeredOnly.
  autopilot?: Autopilot;
  // How long to look for a confirmation after Submit; tests shorten it.
  confirmWaitMs?: number;
  // Shared with the worker, so an error it catches after Submit is also reported as unclear.
  attempt?: AttemptState;
};

// submitMayHaveGone: Submit was clicked (or, in mode B, the user was asked to click it) and the site hasn't
// said no. From then on, anything short of a confirmation is unclear, so a retry can't apply twice.
// pageBefore (mode B): the final screen as the user got it, so only wording that appears after their Submit counts.
export type AttemptState = { submitMayHaveGone: boolean; pageBefore?: PageBefore };

export const unclear = (reason: string): ApplyResult => ({ outcome: 'unclear', reason: reason.slice(0, 2000) });

/** A failure once Submit may have gone through is unclear, never failed. */
export function settle<T extends ApplyOutcome>(outcome: T, attempt: AttemptState): T | ApplyResult {
  if (outcome.outcome !== 'failed' || !attempt.submitMayHaveGone) return outcome;
  return unclear(`Submit may have gone through, then: ${outcome.error}`);
}

// alreadySubmitted stays inside Apply: a duplicate job must not change a submitted application.
export type ApplyOutcome = { outcome: 'alreadySubmitted' } | ApplyResult;

export type Ctx = ApplyContext & { attempt: AttemptState; report(step: ApplyStep, message: string): Promise<void> };

// A CAPTCHA is a login handoff: either way a person has to finish it in the browser.
export const handoffFor: Record<Blocker, Handoff> = { login: 'login', captcha: 'login', unsupported: 'unsupported' };
