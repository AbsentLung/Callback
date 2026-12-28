import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, extname, join } from 'node:path';
import type { BrowserContext } from 'playwright';
import type { ApplyMode, ApplyTarget, Id } from '@callback/shared';
import type { JsonGetter } from '../fetch/sources/http.js';
import type { BlobStorage } from '../storage/blobStorage.js';
import type { CoreClient } from './coreClient.js';
import { type AttemptState, settle } from './context.js';
import { type ApplyOutcome, runApply } from './engine.js';
import { watchAshbyForm } from './ats/ashby.js';
import { setAtsFields } from './ats/fields.js';
import { loadGreenhouseFields } from './ats/greenhouse.js';
import { guardWrites } from './ats/writeGuard.js';

export type WorkerDeps = {
  core: CoreClient;
  storage: BlobStorage;
  // Mode B needs a visible window; A and C run headless.
  launch(mode: ApplyMode): Promise<BrowserContext>;
  dryRun: boolean;
  humanWaitMs: number;
  // For the ATS's public question API (Greenhouse); spaced like Fetch's requests.
  http: JsonGetter;
  // Where the temp resume and cover letter go; the OS temp folder unless a test needs its own.
  tempRoot?: string;
};

/**
 * The upload's file name, which the employer sees: the user's own name made safe for a path,
 * or <fallback>.<ext> when there is none. The key is a UUID, so it only lends its extension.
 */
export function uploadFileName(name: string | null, key: string, fallback = 'resume'): string {
  const cleaned = basename((name ?? '').replace(/\\/g, '/'))
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 ._()-]+/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/^[\s._-]+|[\s._-]+$/g, '');
  const ownExt = extname(cleaned).slice(0, 10);
  const stem = cleaned.slice(0, cleaned.length - extname(cleaned).length).slice(0, 100).trim();
  const ext = ownExt || extname(key).slice(0, 10);
  return `${stem || fallback}${ext}`;
}

type TempFile = { path: string; cleanup(): Promise<void> };

/** Writes a stored file to a temp file for an upload field, under the name the employer will see. */
async function tempFile(storage: BlobStorage, key: string, name: string | null, root: string, fallback: string): Promise<TempFile> {
  // Read first: a missing blob must not leave an empty temp folder behind.
  const bytes = await storage.get(key);
  const dir = await mkdtemp(join(root, `callback-${fallback}-`));
  const cleanup = () => rm(dir, { recursive: true, force: true });
  const path = join(dir, uploadFileName(name, key, fallback));
  await writeFile(path, bytes).catch(async (err: unknown) => {
    await cleanup();
    throw err;
  });
  return { path, cleanup };
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message.slice(0, 2000) : 'Unknown error';
}

/** Greenhouse's question data, when Core knows the board; without it the page alone is read. */
async function loadAtsFields(deps: WorkerDeps, target: ApplyTarget, context: BrowserContext): Promise<void> {
  if (target.source !== 'Greenhouse' || !target.boardToken) return;
  const fields = await loadGreenhouseFields(deps.http, target.boardToken, target.externalId);
  if (fields) setAtsFields(context, fields);
}

/** One apply job: open the application's page in Chromium and run the engine. Never throws. */
export async function handleApplyJob(deps: WorkerDeps, applicationId: Id, signal: AbortSignal): Promise<ApplyOutcome> {
  let context: BrowserContext | null = null;
  let resume: TempFile | null = null;
  let coverLetter: TempFile | null = null;
  const attempt: AttemptState = { submitMayHaveGone: false };
  const closeOnCancel = () => void context?.close().catch(() => undefined);
  signal.addEventListener('abort', closeOnCancel, { once: true });
  try {
    const target = await deps.core.getApplication(applicationId);
    const root = deps.tempRoot ?? tmpdir();
    resume = await tempFile(deps.storage, target.resumeKey, target.resumeName, root, 'resume');
    if (target.coverLetterKey) {
      coverLetter = await tempFile(deps.storage, target.coverLetterKey, target.coverLetterName, root, 'cover-letter');
    }
    context = await deps.launch(target.mode);
    if (signal.aborted) throw new Error('Cancelled');
    const page = context.pages()[0] ?? (await context.newPage());
    await deps.core.progress(applicationId, 'opening', `Opening ${new URL(target.url).host}`);
    if (deps.dryRun) await guardWrites(context);
    // Ashby's page loads its form once, while it starts; catch that response.
    watchAshbyForm(context);
    await loadAtsFields(deps, target, context);
    await page.goto(target.url);
    return await runApply({
      applicationId, mode: target.mode, page, core: deps.core, resumePath: resume.path, coverLetterPath: coverLetter?.path ?? null,
      dryRun: deps.dryRun, humanWaitMs: deps.humanWaitMs, autopilot: target.autopilot, signal, attempt,
    });
  } catch (err) {
    // The engine couldn't report (or never ran): tell Core here, if it is reachable at all. Unclear once Submit may have gone.
    const outcome = settle({ outcome: 'failed', error: signal.aborted ? 'Cancelled' : errorText(err) }, attempt);
    await deps.core.result(applicationId, outcome).catch((e: unknown) => console.error('apply: could not report result', e));
    return outcome;
  } finally {
    signal.removeEventListener('abort', closeOnCancel);
    await context?.close().catch(() => undefined);
    await resume?.cleanup();
    await coverLetter?.cleanup();
  }
}
