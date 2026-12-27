import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import type { BrowserContext } from 'playwright';
import type { ApplyMode, Id } from '@callback/shared';
import type { BlobStorage } from '../storage/blobStorage.js';
import type { CoreClient } from './coreClient.js';
import { type ApplyOutcome, runApply } from './engine.js';

export type WorkerDeps = {
  core: CoreClient;
  storage: BlobStorage;
  // Mode B needs a visible window; A and C run headless.
  launch(mode: ApplyMode): Promise<BrowserContext>;
  dryRun: boolean;
  humanWaitMs: number;
};

/** Writes the resume to a temp file for the upload field, keeping its file name (the employer sees it). */
async function resumeFile(storage: BlobStorage, key: string): Promise<{ path: string; cleanup(): Promise<void> }> {
  const dir = await mkdtemp(join(tmpdir(), 'callback-resume-'));
  const path = join(dir, basename(key));
  await writeFile(path, await storage.get(key));
  return { path, cleanup: () => rm(dir, { recursive: true, force: true }) };
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message.slice(0, 2000) : 'Unknown error';
}

/** One apply job: open the application's page in Chromium and run the engine. Never throws. */
export async function handleApplyJob(deps: WorkerDeps, applicationId: Id, signal: AbortSignal): Promise<ApplyOutcome> {
  let context: BrowserContext | null = null;
  let resume: Awaited<ReturnType<typeof resumeFile>> | null = null;
  const closeOnCancel = () => void context?.close().catch(() => undefined);
  signal.addEventListener('abort', closeOnCancel, { once: true });
  try {
    const target = await deps.core.getApplication(applicationId);
    resume = await resumeFile(deps.storage, target.resumeKey);
    context = await deps.launch(target.mode);
    if (signal.aborted) throw new Error('Cancelled');
    const page = context.pages()[0] ?? (await context.newPage());
    await deps.core.progress(applicationId, 'opening', `Opening ${new URL(target.url).host}`);
    await page.goto(target.url);
    return await runApply({
      applicationId, mode: target.mode, page, core: deps.core, resumePath: resume.path,
      dryRun: deps.dryRun, humanWaitMs: deps.humanWaitMs, autopilot: target.autopilot, signal,
    });
  } catch (err) {
    // Failed before the engine could report: tell Core here, if it is reachable at all.
    const outcome: ApplyOutcome = { outcome: 'failed', error: signal.aborted ? 'Cancelled' : errorText(err) };
    await deps.core.result(applicationId, outcome).catch((e: unknown) => console.error('apply: could not report result', e));
    return outcome;
  } finally {
    signal.removeEventListener('abort', closeOnCancel);
    await context?.close().catch(() => undefined);
    await resume?.cleanup();
  }
}
