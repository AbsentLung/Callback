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

  it('gives the daily pick two hours before it expires, scheduled or sent by hand', async () => {
    await queue.boss.updateQueue('dailyPick', { expireInSeconds: 900 });
    const again = await createPgBossQueue(testDatabaseUrl, 'Europe/Berlin');
    await again.stop();
    expect((await queue.boss.getQueue('dailyPick'))?.expireInSeconds).toBe(7200);
    expect((await queue.boss.getQueue('fetch'))?.expireInSeconds).toBe(7200);
    await queue.send('dailyPick', {});
    const [job] = await queue.boss.findJobs('dailyPick');
    expect(job?.expireInSeconds).toBe(7200);
    await queue.cancel('dailyPick', {});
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

  describe('apply jobs', () => {
    // The worker from the delivery test above would take these jobs first.
    beforeAll(() => queue.boss.offWork('apply'));

    it('never retry, may run for two hours and send heartbeats', async () => {
      await queue.send('apply', { applicationId: 101 });
      const [job] = await queue.boss.findJobs('apply', { data: { applicationId: 101 } });
      expect(job).toMatchObject({ retryLimit: 0, expireInSeconds: 7200, heartbeatSeconds: 10 });
      await queue.cancel('apply', { applicationId: 101 });
    });

    it('cancels a queued apply by its applicationId only', async () => {
      await queue.send('apply', { applicationId: 102 });
      await queue.send('apply', { applicationId: 103 });
      expect(await queue.cancel('apply', { applicationId: 102 })).toBe(1);
      const [mine] = await queue.boss.findJobs('apply', { data: { applicationId: 102 } });
      const [other] = await queue.boss.findJobs('apply', { data: { applicationId: 103 } });
      expect(mine?.state).toBe('cancelled');
      expect(other?.state).toBe('created');
      await queue.cancel('apply', { applicationId: 103 });
      expect(await queue.cancel('apply', { applicationId: 999 })).toBe(0);
    });

    it('reports an open apply job until it is cancelled', async () => {
      expect(await queue.hasOpenJob('apply', { applicationId: 105 })).toBe(false);
      await queue.send('apply', { applicationId: 105 });
      expect(await queue.hasOpenJob('apply', { applicationId: 105 })).toBe(true);
      await queue.cancel('apply', { applicationId: 105 });
      expect(await queue.hasOpenJob('apply', { applicationId: 105 })).toBe(false);
    });

    it('aborts a running apply when it is cancelled', async () => {
      let started!: () => void;
      const running = new Promise<void>((r) => { started = r; });
      const aborted = new Promise<boolean>((resolve) => {
        void queue.work('apply', async (_data, { signal }) => {
          started();
          await new Promise((r) => signal.addEventListener('abort', r, { once: true }));
          resolve(signal.aborted);
        });
      });
      await queue.send('apply', { applicationId: 104 });
      await running;
      expect(await queue.cancel('apply', { applicationId: 104 })).toBe(1);
      expect(await aborted).toBe(true);
    }, 30_000);
  });
});
