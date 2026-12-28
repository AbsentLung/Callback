import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { BrowserContext } from 'playwright';
import { testDatabaseUrl } from '../db/testDb.js';
import { createPgBossQueue, type PgBossQueue } from '../queue/pgBossQueue.js';
import { BlobNotFoundError, type BlobStorage } from '../storage/blobStorage.js';
import { MemoryCoreClient } from './coreClient.js';
import { isWatchingAshby } from './ats/ashby.js';
import { isGuarded } from './ats/writeGuard.js';
import { useFakeAts } from './fakeAts/testHarness.js';
import { handleApplyJob, uploadFileName, type WorkerDeps } from './worker.js';

const { h } = useFakeAts();

// A temp root of this file's own, so other test runs on the machine can't change what it sees.
let tempRoot: string;
beforeAll(async () => { tempRoot = await mkdtemp(join(tmpdir(), 'callback-worker-test-')); });
afterAll(() => rm(tempRoot, { recursive: true, force: true }));

const bank: [string, string][] = [
  ['First name', 'Joey'], ['Last name', 'B'], ['Email', 'joey@example.com'],
  ['Why do you want to work here?', 'I use it daily.'], ['Years of professional experience', '6-9'],
  ['Are you authorized to work in the US?', 'Yes'], ['I agree to the privacy policy', 'Yes'],
];

const letterKey = 'coverLetters/9d1c2b3a-4e5f-4a6b-8c7d-0e1f2a3b4c5d.pdf';
const storage: BlobStorage = {
  async get(key) {
    if (key === letterKey) return new TextEncoder().encode('%PDF-1.4 cover letter');
    if (key !== 'resumes/3f2b9c1e-7a4d-4e8b-9c1a-2b3c4d5e6f70.pdf') throw new BlobNotFoundError(key);
    return new TextEncoder().encode('%PDF-1.4 resume');
  },
  async put() { throw new Error('Apply never writes blobs'); },
  async delete() { throw new Error('Apply never deletes blobs'); },
};

function setup(over: Partial<MemoryCoreClient['application']> = {}, dryRun = false) {
  const core = new MemoryCoreClient(new Map(bank.map(([q, answer]) => [q, { answer, source: 'answerBank', confidence: 'high' }])));
  core.application = { mode: 'C', url: h.ats.postingUrl('link'), resumeKey: 'resumes/3f2b9c1e-7a4d-4e8b-9c1a-2b3c4d5e6f70.pdf', resumeName: 'Joey B Resume.pdf', autopilot: 'answeredOnly',
    source: 'Greenhouse', externalId: 'link', boardToken: null,
    coverLetterKey: null, coverLetterName: null, ...over };
  const contexts: BrowserContext[] = [];
  const deps: WorkerDeps = {
    core, storage, dryRun, humanWaitMs: 20_000, tempRoot,
    http: { getJson: async () => { throw new Error("tests make no network calls"); } },
    launch: async () => { const c = await h.browser.newContext(); contexts.push(c); return c; },
  };
  return { core, deps, contexts };
}

const leftovers = () => readdir(tempRoot);

describe('uploadFileName', () => {
  const key = 'resumes/3f2b9c1e-7a4d-4e8b-9c1a-2b3c4d5e6f70.pdf';
  it('keeps a plain name and never shows the key', () => {
    expect(uploadFileName('Joey B Resume.pdf', key)).toBe('Joey B Resume.pdf');
    expect(uploadFileName(null, key)).toBe('resume.pdf');
    expect(uploadFileName('   ', key)).toBe('resume.pdf');
    expect(uploadFileName(null, 'resumes/3f2b9c1e')).toBe('resume');
    expect(uploadFileName(null, 'coverLetters/1.docx', 'cover-letter')).toBe('cover-letter.docx');
  });

  it('strips paths, accents and unsafe characters', () => {
    expect(uploadFileName('../../etc/passwd', key)).toBe('passwd.pdf');
    expect(uploadFileName('C:\\Users\\me\\CV.docx', key)).toBe('CV.docx');
    expect(uploadFileName('Résumé 2026.pdf', key)).toBe('Resume 2026.pdf');
    expect(uploadFileName('<b>CV</b>.pdf', key)).toBe('b_.pdf');
    expect(uploadFileName('CV: "final" *v2*.pdf', key)).toBe('CV_ _final_ _v2_.pdf');
    expect(uploadFileName('Joey B Resume', key)).toBe('Joey B Resume.pdf');
    expect(uploadFileName(`${'a'.repeat(300)}.pdf`, key)).toBe(`${'a'.repeat(100)}.pdf`);
  });
});

describe('apply worker', () => {
  it('opens the job page, applies with the stored resume and cleans up', async () => {
    const before = h.ats.submissions.length;
    const { core, deps, contexts } = setup();
    expect(await handleApplyJob(deps, 1, new AbortController().signal)).toMatchObject({ outcome: 'submitted' });
    expect(core.events[0]?.step).toBe('opening');
    expect(h.ats.submissions.slice(before)).toEqual([expect.objectContaining({ resumeFileName: 'Joey B Resume.pdf', coverLetterFileName: '' })]);
    expect(core.results).toEqual([expect.objectContaining({ outcome: 'submitted' })]);
    expect(contexts[0]?.pages()).toEqual([]);
    expect(await leftovers()).toEqual([]);
  });

  it("attaches this attempt's cover letter under the name the user uploaded, and cleans it up", async () => {
    const before = h.ats.submissions.length;
    const { deps } = setup({ coverLetterKey: letterKey, coverLetterName: 'Cover letter – Acme.pdf' });
    expect(await handleApplyJob(deps, 1, new AbortController().signal)).toMatchObject({ outcome: 'submitted' });
    expect(h.ats.submissions.slice(before)).toEqual([
      expect.objectContaining({ resumeFileName: 'Joey B Resume.pdf', coverLetterFileName: 'Cover letter _ Acme.pdf' }),
    ]);
    expect(await leftovers()).toEqual([]);
  });

  it('reports failed when the cover letter is missing from storage, without opening a browser', async () => {
    const { core, deps, contexts } = setup({ coverLetterKey: 'coverLetters/gone.pdf', coverLetterName: 'Letter.pdf' });
    expect(await handleApplyJob(deps, 1, new AbortController().signal)).toMatchObject({ outcome: 'failed' });
    expect(core.results).toEqual([expect.objectContaining({ outcome: 'failed' })]);
    expect(contexts).toEqual([]);
    expect(await leftovers()).toEqual([]);
  });

  it('keeps dry run on: stops before Submit and reports a dryRun result', async () => {
    const before = h.ats.submissions.length;
    const { core, deps } = setup({}, true);
    // The write guard and the Ashby form listener must be on before the job page sends its first request.
    const guardedAtFirstRequest: boolean[] = [];
    const launch = deps.launch;
    deps.launch = async (mode) => {
      const c = await launch(mode);
      c.once('request', () => guardedAtFirstRequest.push(isGuarded(c) && isWatchingAshby(c)));
      return c;
    };
    expect(await handleApplyJob(deps, 1, new AbortController().signal)).toEqual({ outcome: 'dryRun' });
    expect(h.ats.submissions.length).toBe(before);
    expect(core.results).toEqual([{ outcome: 'dryRun' }]);
    expect(guardedAtFirstRequest).toEqual([true]);
  });

  it("reports unclear from its own catch when Core can't take the result after Submit", async () => {
    const { core, deps } = setup();
    const sent: unknown[] = [];
    let calls = 0;
    core.result = async (_id, result) => {
      calls += 1;
      if (calls === 1) throw new Error('Core is down');
      sent.push(result);
    };
    expect(await handleApplyJob(deps, 1, new AbortController().signal))
      .toEqual({ outcome: 'unclear', reason: 'Submit may have gone through, then: Core is down' });
    expect(sent).toEqual([{ outcome: 'unclear', reason: 'Submit may have gone through, then: Core is down' }]);
  });

  it("loads Greenhouse's questions for a known board before opening the page, and skips the API otherwise", async () => {
    const urls: string[] = [];
    for (const over of [{ boardToken: 'acme' }, { boardToken: null }, { source: 'Lever', boardToken: 'acme' }]) {
      const { core, deps } = setup(over, true);
      deps.http = { getJson: async (url) => { urls.push(url); return { questions: [] }; } };
      expect((await handleApplyJob(deps, 1, new AbortController().signal)).outcome).toBe('dryRun');
      expect(core.results.at(-1)).toEqual({ outcome: 'dryRun' });
    }
    expect(urls).toEqual(['https://boards-api.greenhouse.io/v1/boards/acme/jobs/link?questions=true']);
  });

  it('reports failed when the resume is missing, without opening a browser', async () => {
    const { core, deps, contexts } = setup({ resumeKey: 'resumes/missing.pdf' });
    expect(await handleApplyJob(deps, 1, new AbortController().signal)).toEqual({ outcome: 'failed', error: 'Blob not found: resumes/missing.pdf' });
    expect(core.results).toEqual([{ outcome: 'failed', error: 'Blob not found: resumes/missing.pdf' }]);
    expect(contexts).toEqual([]);
    expect(await leftovers()).toEqual([]);
  });

  it('stops a mode B apply that is waiting for the user when it is cancelled', async () => {
    const { core, deps, contexts } = setup({ mode: 'B' });
    const cancel = new AbortController();
    const run = handleApplyJob(deps, 1, cancel.signal);
    await expect.poll(() => core.events.some((e) => e.step === 'waitingForYou'), { timeout: 15_000 }).toBe(true);
    cancel.abort();
    // It was waiting on the Submit screen, so the user may have clicked Submit first.
    const cancelled = { outcome: 'unclear', reason: 'Submit may have gone through, then: Cancelled' };
    expect(await run).toEqual(cancelled);
    expect(core.results).toEqual([cancelled]);
    expect(contexts[0]?.pages()).toEqual([]);
  });
});

describe('apply worker on the real queue', () => {
  let queue: PgBossQueue;
  beforeAll(async () => { queue = await createPgBossQueue(testDatabaseUrl, 'UTC'); }, 30_000);
  afterAll(() => queue.stop());

  it('runs an apply job and lets Core cancel it while it waits', async () => {
    const { core, deps } = setup({ mode: 'B' });
    const finished = new Promise<unknown>((resolve) => {
      void queue.work('apply', async ({ applicationId }, { signal }) => resolve(await handleApplyJob(deps, applicationId, signal)));
    });
    await queue.send('apply', { applicationId: 42 });
    await expect.poll(() => core.events.some((e) => e.step === 'waitingForYou'), { timeout: 15_000 }).toBe(true);
    expect(await queue.cancel('apply', { applicationId: 42 })).toBe(1);
    expect(await finished).toEqual({ outcome: 'unclear', reason: 'Submit may have gone through, then: Cancelled' });
  }, 40_000);
});
