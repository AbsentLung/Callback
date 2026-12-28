import { z } from 'zod';
import { cursorQuerySchema, idSchema, pageSchema, timestampSchema } from './common.js';
import { activityKindSchema, applyStepSchema, handoffSchema } from './enums.js';

// GET /activity: what the workers did and why, newest first.
export const activityQuerySchema = cursorQuerySchema.extend({ kind: activityKindSchema.optional() });
export type ActivityQuery = z.infer<typeof activityQuerySchema>;

export const activityItemSchema = z.object({
  id: idSchema,
  at: timestampSchema,
  kind: activityKindSchema,
  // The "why", written for a person, e.g. "Stopped: the site asks you to sign in".
  message: z.string(),
  // Jobs fetched, picked, rescored or skipped in that run; null when nothing was counted.
  count: z.number().int().nonnegative().nullable(),
  step: applyStepSchema.nullable(),
  handoff: handoffSchema.nullable(),
  applicationId: idSchema.nullable(),
  searchProfileId: idSchema.nullable(),
  jobId: idSchema.nullable(),
  sourceId: idSchema.nullable(),
  // Names of what the row points at, for display; null when it points at nothing of that kind.
  jobTitle: z.string().nullable(),
  companyName: z.string().nullable(),
  searchProfileName: z.string().nullable(),
  sourceName: z.string().nullable(),
});
export type ActivityItem = z.infer<typeof activityItemSchema>;

export const activityPageSchema = pageSchema(activityItemSchema);
export type ActivityPage = z.infer<typeof activityPageSchema>;
