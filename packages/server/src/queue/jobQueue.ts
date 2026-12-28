import { z } from 'zod';
import { idSchema } from '@callback/shared';

export const queuePayloads = {
  // No searchProfileId means fetch for every profile (the 6-hourly run).
  fetch: z.object({ searchProfileId: idSchema.optional() }),
  dailyPick: z.object({}),
  // Core sends this when a search profile is saved; the Fetch Service works it.
  rescore: z.object({ searchProfileId: idSchema }),
  // Approving in mode A re-sends apply with the same applicationId, so Apply resumes that attempt.
  apply: z.object({ applicationId: idSchema }),
};

export type QueueName = keyof typeof queuePayloads;
export type QueuePayload<N extends QueueName> = z.infer<(typeof queuePayloads)[N]>;
export const queueNames = Object.keys(queuePayloads) as QueueName[];

// Fetch and the daily pick run in the configured (machine-local by default) time zone.
export const schedules: { name: QueueName; cron: string }[] = [
  { name: 'fetch', cron: '0 */6 * * *' },
  { name: 'dailyPick', cron: '0 5 * * *' },
];

// Set on the queue, so the 5 AM scheduled job and a manual send both get it: writing 50 fit
// notes on a small local model can outlast pg-boss's 15-minute default.
export const queueOptions: Partial<Record<QueueName, { expireInSeconds: number }>> = {
  dailyPick: { expireInSeconds: 2 * 60 * 60 },
  // A new Hacker News thread is ~320 comments at 1.5 s each, plus every company board.
  fetch: { expireInSeconds: 2 * 60 * 60 },
};

export type SendOptions = { retryLimit: number; expireInSeconds: number; heartbeatSeconds: number };

// Set per job, not per queue, because pg-boss can't change a queue's heartbeat once it exists.
export const sendOptions: Partial<Record<QueueName, SendOptions>> = {
  // An apply never retries by itself (it could submit twice), mode B may wait 30+ minutes for
  // the user, and the heartbeat lets a cancel stop a running apply within seconds.
  apply: { retryLimit: 0, expireInSeconds: 2 * 60 * 60, heartbeatSeconds: 10 },
};

/** Aborted when the job is cancelled or no longer held by this worker. */
export type JobControl = { signal: AbortSignal };

// Kept small so pg-boss can be swapped for BullMQ or similar later (Q9).
export interface JobQueue {
  send<N extends QueueName>(name: N, data: QueuePayload<N>): Promise<void>;
  work<N extends QueueName>(
    name: N,
    handler: (data: QueuePayload<N>, job: JobControl) => Promise<void>,
  ): Promise<void>;
  /** Cancels queued or running jobs whose payload contains `match`; returns how many. */
  cancel<N extends QueueName>(name: N, match: Partial<QueuePayload<N>>): Promise<number>;
  /** Whether a queued, retrying or running job's payload contains `match`. */
  hasOpenJob<N extends QueueName>(name: N, match: Partial<QueuePayload<N>>): Promise<boolean>;
  stop(): Promise<void>;
}
