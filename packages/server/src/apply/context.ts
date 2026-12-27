import type { Page } from 'playwright';
import type { ApplyMode, ApplyResult, Autopilot, Handoff, Id } from '@callback/shared';
import type { CoreClient } from './coreClient.js';
import type { Blocker } from './formReader.js';
import type { ApplyStep } from './steps.js';

export type ApplyContext = {
  applicationId: Id;
  mode: ApplyMode;
  page: Page;
  core: CoreClient;
  resumePath: string;
  dryRun: boolean;
  // Mode B: how long to wait for the user to act in the browser before giving up.
  humanWaitMs: number;
  // Aborted when the user cancels; the worker then closes the browser.
  signal?: AbortSignal;
  // Mode C: the user's autopilot bar; unset means the stricter answeredOnly.
  autopilot?: Autopilot;
};

// dryRun and alreadySubmitted stay inside Apply: neither changes the application in Core.
export type ApplyOutcome = { outcome: 'dryRun' } | { outcome: 'alreadySubmitted' } | ApplyResult;

export type Ctx = ApplyContext & { report(step: ApplyStep, message: string): Promise<void> };

// A CAPTCHA is a login handoff: either way a person has to finish it in the browser.
export const handoffFor: Record<Blocker, Handoff> = { login: 'login', captcha: 'login', unsupported: 'unsupported' };
