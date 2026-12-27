import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testDatabaseUrl } from '../db/testDb.js';
import type { QueuePayload } from './jobQueue.js';
import { createPgBossQueue, type PgBossQueue } from './pgBossQueue.js';

describe('pg-boss queue', () => {
  let queue: PgBossQueue;

  beforeAll(async () => {
    queue = await createPgBossQueue(testDatabaseUrl, 'Europe/Berlin');
  }, 30_000);
  afterAll(() => queue.stop());

  it('schedules fetch every 6 hours and the daily pick at 5 AM in the given zone', async () => {
    const found = await queue.boss.getSchedules();
    const byName = Object.fromEntries(found.map((s) => [s.name, s]));
    expect(byName.fetch).toMatchObject({ cron: '0 */6 * * *', timezone: 'Europe/Berlin' });
    expect(byName.dailyPick).toMatchObject({ cron: '0 5 * * *', timezone: 'Europe/Berlin' });
  });

  it('delivers a validated apply job to its worker', async () => {
    const received = new Promise<QueuePayload<'apply'>>((resolve) => {
      void queue.work('apply', async (data) => resolve(data));
    });
    await queue.send('apply', { applicationId: 7 });
    expect(await received).toEqual({ applicationId: 7 });
  }, 15_000);

  it('refuses a bad payload before it reaches the queue', async () => {
    await expect(queue.send('apply', { applicationId: -1 })).rejects.toThrow();
    // Cast on purpose: the type stops this at compile time, the schema at run time.
    await expect(queue.send('rescore', {} as QueuePayload<'rescore'>)).rejects.toThrow();
  });
});
