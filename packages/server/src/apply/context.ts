import type { Page } from 'playwright';
import type { ApplyMode, ApplyResult, ApplyStep, Autopilot, Handoff, Id } from '@callback/shared';
import type { CoreClient } from './coreClient.js';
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
};

// alreadySubmitted stays inside Apply: a duplicate job must not change a submitted application.
export type ApplyOutcome = { outcome: 'alreadySubmitted' } | ApplyResult;

export type Ctx = ApplyContext & { report(step: ApplyStep, message: string): Promise<void> };

// A CAPTCHA is a login handoff: either way a person has to finish it in the browser.
export const handoffFor: Record<Blocker, Handoff> = { login: 'login', captcha: 'login', unsupported: 'unsupported' };
