import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { companyRow } from '../../db/companies.js';
import { applications, companies, jobs, matches, searchProfiles, sources } from '../../db/schema/index.js';
import { createTestApp, recordingQueue, type RecordingQueue, resetDb, type TestApp } from '../testApp.js';
import { AttemptEvents } from './attemptEvents.js';
import { StalledSweep, stalledError } from './stalledSweep.js';
import { unclearBecause } from './unclear.js';

let t: TestApp;
let matchId: number;
let queue: RecordingQueue;
let sweep: StalledSweep;
let ended: number[];

beforeAll(async () => {
  t = await createTestApp();
});
beforeEach(async () => {
  await resetDb(t.db);
  const [p] = await t.db.insert(searchProfiles).values({ userId: t.userId, name: 'SWE', salaryFloor: 1 }).returning();
  const [c] = await t.db.insert(companies).values(companyRow('Acme')).returning();
  const [s] = await t.db.select().from(sources).limit(1);
  const [j] = await t.db.insert(jobs).values({
    companyId: c!.id, sourceId: s!.id, externalId: 'e', url: 'https://x', title: 'Engineer', titleKey: 'engineer', raw: {},
  }).returning();
  const [m] = await t.db.insert(matches).values({ searchProfileId: p!.id, jobId: j!.id, score: 1 }).returning();
  matchId = m!.id;
  queue = recordingQueue();
  ended = [];
  const events = new AttemptEvents(t.db, t.app.log);
  const realEnded = events.ended.bind(events);
  events.ended = async (id, why, at) => { ended.push(id); await realEnded(id, why, at); };
  sweep = new StalledSweep(t.db, queue, events, t.app.log);
});
afterAll(() => t.close());

const addAttempt = async (fields: Partial<typeof applications.$inferInsert>) => {
  const [a] = await t.db.insert(applications).values({
    matchId, mode: 'C', resumeKey: 'r', title: 'Engineer', companyName: 'Acme', url: 'https://x', workSetup: 'remote', ...fields,
  }).returning();
  return a!.id;
};
const attempt = async (id: number) => (await t.db.select().from(applications).where(eq(applications.id, id)))[0]!;

describe('StalledSweep', () => {
  it('at startup ends jobless running attempts: unclear if Submit may have been clicked, else failed', async () => {
    const submitting = await addAttempt({ step: 'submitting' });
    const modeB = await addAttempt({ mode: 'B', step: 'waitingForYou' });
    const reading = await addAttempt({ step: 'reading' });
    const queued = await addAttempt({});
    expect((await sweep.sweep()).sort()).toEqual([submitting, modeB, reading, queued].sort());
    for (const id of [submitting, modeB]) {
      expect(await attempt(id)).toMatchObject({ handoff: 'unclear', error: unclearBecause.stopped, appliedAt: null });
    }
    for (const id of [reading, queued]) expect(await attempt(id)).toMatchObject({ handoff: null, error: stalledError });
    expect((await attempt(reading)).endedAt).not.toBeNull();
    expect(ended.sort()).toEqual([submitting, modeB, reading, queued].sort());
  });

  it('leaves alone attempts with a live job, mode A waiting for review, and ended ones', async () => {
    const live = await addAttempt({ step: 'drafting' });
    queue.open.add(live);
    const review = await addAttempt({ mode: 'A', step: 'waitingForYou' });
    const done = await addAttempt({ endedAt: new Date(), error: 'Timed out' });
    expect(await sweep.sweep()).toEqual([]);
    expect(await attempt(live)).toMatchObject({ endedAt: null });
    expect(await attempt(review)).toMatchObject({ endedAt: null, handoff: null });
    expect(await attempt(done)).toMatchObject({ error: 'Timed out' });
  });

  it('after startup, ends an attempt only when two sweeps in a row find no job', async () => {
    await sweep.sweep();
    const id = await addAttempt({ step: 'opening' });
    expect(await sweep.sweep()).toEqual([]);
    expect(await sweep.sweep()).toEqual([id]);

    // A job that shows up between sweeps (the send after insert) clears the first miss.
    const late = await addAttempt({});
    expect(await sweep.sweep()).toEqual([]);
    queue.open.add(late);
    expect(await sweep.sweep()).toEqual([]);
    queue.open.delete(late);
    expect(await sweep.sweep()).toEqual([]);
    expect(await sweep.sweep()).toEqual([late]);
  });
});
