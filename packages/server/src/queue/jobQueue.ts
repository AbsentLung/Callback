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

// Kept small so pg-boss can be swapped for BullMQ or similar later (Q9).
export interface JobQueue {
  send<N extends QueueName>(name: N, data: QueuePayload<N>): Promise<void>;
  work<N extends QueueName>(
    name: N,
    handler: (data: QueuePayload<N>) => Promise<void>,
  ): Promise<void>;
  stop(): Promise<void>;
}
