import { PgBoss } from 'pg-boss';
import {
  type JobQueue, queueNames, queuePayloads, type QueueName, type QueuePayload, schedules,
} from './jobQueue.js';

export type PgBossQueue = JobQueue & { boss: PgBoss };

export async function createPgBossQueue(
  databaseUrl: string,
  timeZone: string,
): Promise<PgBossQueue> {
  const boss = new PgBoss(databaseUrl);
  boss.on('error', (err) => console.error('pg-boss error', err));
  await boss.start();
  for (const name of queueNames) await boss.createQueue(name);
  // Upserts, so every process can call this safely.
  for (const s of schedules) await boss.schedule(s.name, s.cron, {}, { tz: timeZone });

  return {
    boss,
    async send<N extends QueueName>(name: N, data: QueuePayload<N>) {
      await boss.send(name, queuePayloads[name].parse(data));
    },
    async work<N extends QueueName>(name: N, handler: (data: QueuePayload<N>) => Promise<void>) {
      await boss.work(name, async (jobs) => {
        // Payloads come back from the database, so check them again before use.
        for (const job of jobs) {
          await handler(queuePayloads[name].parse(job.data) as QueuePayload<N>);
        }
      });
    },
    async stop() {
      await boss.stop({ graceful: true });
    },
  };
}
