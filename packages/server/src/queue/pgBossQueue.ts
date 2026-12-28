import { PgBoss } from 'pg-boss';
import {
  type JobControl, type JobQueue, queueNames, queueOptions, queuePayloads, type QueueName, type QueuePayload, schedules, sendOptions,
} from './jobQueue.js';

export type PgBossQueue = JobQueue & { boss: PgBoss };

export async function createPgBossQueue(
  databaseUrl: string,
  timeZone: string,
): Promise<PgBossQueue> {
  const boss = new PgBoss(databaseUrl);
  boss.on('error', (err) => console.error('pg-boss error', err));
  await boss.start();
  for (const name of queueNames) {
    const options = queueOptions[name];
    await boss.createQueue(name, options);
    // createQueue leaves an existing queue as it was.
    if (options) await boss.updateQueue(name, options);
  }
  // Upserts, so every process can call this safely.
  for (const s of schedules) await boss.schedule(s.name, s.cron, {}, { tz: timeZone });

  const openJobs = async <N extends QueueName>(name: N, match: Partial<QueuePayload<N>>) =>
    (await boss.findJobs(name, { data: match }))
      .filter((j) => j.state === 'created' || j.state === 'retry' || j.state === 'active');

  return {
    boss,
    async send<N extends QueueName>(name: N, data: QueuePayload<N>) {
      await boss.send(name, queuePayloads[name].parse(data), sendOptions[name] ?? {});
    },
    async work<N extends QueueName>(name: N, handler: (data: QueuePayload<N>, job: JobControl) => Promise<void>) {
      await boss.work(name, async (jobs) => {
        // Payloads come back from the database, so check them again before use.
        for (const job of jobs) {
          await handler(queuePayloads[name].parse(job.data) as QueuePayload<N>, { signal: job.signal });
        }
      });
    },
    async cancel<N extends QueueName>(name: N, match: Partial<QueuePayload<N>>) {
      const open = await openJobs(name, match);
      if (open.length === 0) return 0;
      return (await boss.cancel(name, open.map((j) => j.id))).affected;
    },
    async hasOpenJob<N extends QueueName>(name: N, match: Partial<QueuePayload<N>>) {
      return (await openJobs(name, match)).length > 0;
    },
    async stop() {
      await boss.stop({ graceful: true });
    },
  };
}
