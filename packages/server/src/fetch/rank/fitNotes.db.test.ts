import { asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resetDb } from '../../core/testApp.js';
import { createDb } from '../../db/client.js';
import { companies, jobs, matches, searchProfiles, sources, spJobTitles, userWatchCompanies } from '../../db/schema/index.js';
import { testDatabaseUrl } from '../../db/testDb.js';
import type { LlmProvider, LlmRequest } from '../../llm/llm.js';
import type { Log } from '../run/log.js';
import { dailyPick } from './dailyPick.js';
import { companyRow } from '../../db/companies.js';

const { db, pool } = createDb(testDatabaseUrl);
const now = new Date(Date.UTC(2026, 11, 28, 10));

// Fake model: echoes the job title back, fails on "Broken", and records every prompt.
const prompts: string[] = [];
const llm: LlmProvider = {
  async generate(req: LlmRequest) {
    prompts.push(req.prompt);
    const title = /Job: (.+?) at /.exec(req.prompt)?.[1] ?? '?';
    if (title === 'Broken') throw new Error('Ollama 500');
    if (title === 'Sloppy') return JSON.stringify({ fits: true, note: 'An exciting opportunity for you.' });
    return JSON.stringify({ fits: true, note: `${title} lines up with your TypeScript work.` });
  },
};
const events: string[] = [];
const log: Log = (event) => events.push(event);

const notes = async () =>
  Object.fromEntries((await db.select({ title: jobs.title, note: matches.fitNote, picked: matches.pickedAt })
    .from(matches).innerJoin(jobs, eq(jobs.id, matches.jobId)).orderBy(asc(matches.score)))
    .map((r) => [r.title, { note: r.note, picked: r.picked !== null }]));

describe('fit notes in the daily pick (fake LLM)', () => {
  beforeAll(async () => {
    const userId = await resetDb(db);
    const [p] = await db.insert(searchProfiles).values({ userId, name: 'Senior SWE', salaryFloor: 150_000 }).returning();
    await db.insert(spJobTitles).values({ searchProfileId: p!.id, title: 'Senior Software Engineer' });
    const [c] = await db.insert(companies).values(companyRow('Acme')).returning();
    const [s] = await db.select().from(sources).where(eq(sources.name, 'Greenhouse'));
    await db.insert(userWatchCompanies).values({ userId, companyId: c!.id });
    const add = async (title: string, score: number, fitNote: string | null = null) => {
      const [j] = await db.insert(jobs).values({
        companyId: c!.id, sourceId: s!.id, externalId: title, url: 'https://x.example', title, titleKey: title.toLowerCase(),
        summary: 'TypeScript all day.', salaryMin: 160_000, raw: {},
      }).returning();
      await db.insert(matches).values({ searchProfileId: p!.id, jobId: j!.id, score, fitNote });
    };
    await add('Top', 90);
    await add('Noted', 85, 'Already has a note.');
    await add('Broken', 80);
    await add('Sloppy', 75);
    await add('Outside the top', 10);
  });
  afterAll(() => pool.end());

  it('notes only the top N without a note, keeps going past failures, then picks', async () => {
    const result = await dailyPick(db, { now, llm, log, fitNotesPerUser: 4, perUser: 2 });
    expect(result).toEqual({ users: 1, picked: 2, fitNotes: 1, fitNoteFailures: 2 });
    expect(prompts).toHaveLength(3);
    expect(prompts[0]).toContain('Search "Senior SWE": titles Senior Software Engineer; pay floor $150,000');
    expect(await notes()).toEqual({
      'Outside the top': { note: null, picked: false },
      Sloppy: { note: null, picked: false },
      Broken: { note: null, picked: false },
      Noted: { note: 'Already has a note.', picked: true },
      Top: { note: 'Top lines up with your TypeScript work.', picked: true },
    });
    expect(events).toContain('fitNote.llmFailed');
  });

  it('does not call the model again the same morning', async () => {
    prompts.length = 0;
    await dailyPick(db, { now: new Date(now.getTime() + 3_600_000), llm, log });
    expect(prompts).toHaveLength(0);
  });
});
