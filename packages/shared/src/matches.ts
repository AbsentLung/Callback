import { z } from 'zod';
import { cursorQuerySchema, idSchema, pageSchema, timestampSchema } from './common.js';
import { matchStateSchema, workSetupSchema } from './enums.js';
import { locationSchema } from './picklists.js';

export const matchesQuerySchema = cursorQuerySchema.extend({ state: matchStateSchema.optional() });

export const jobSummarySchema = z.object({
  id: idSchema,
  title: z.string(),
  url: z.url(),
  workSetup: workSetupSchema,
  salaryMin: z.number().int().nullable(),
  salaryMax: z.number().int().nullable(),
  currency: z.string().nullable(),
  firstSeen: timestampSchema,
  closedAt: timestampSchema.nullable(),
  company: z.object({ id: idSchema, name: z.string() }),
  locations: z.array(locationSchema.extend({ remote: z.boolean() })),
});

export const matchSchema = z.object({
  id: idSchema,
  score: z.number(),
  fitNote: z.string().nullable(),
  vote: z.union([z.literal(1), z.literal(-1)]).nullable(),
  state: matchStateSchema,
  job: jobSummarySchema,
});
export type Match = z.infer<typeof matchSchema>;

// Counts cover every match in the search profile, whichever state was asked for (they label the tabs).
export const matchesPageSchema = pageSchema(matchSchema).extend({
  counts: z.object({
    new: z.number().int().nonnegative(),
    saved: z.number().int().nonnegative(),
    skipped: z.number().int().nonnegative(),
    applied: z.number().int().nonnegative(),
  }),
});
export type MatchesPage = z.infer<typeof matchesPageSchema>;

export const matchDetailSchema = matchSchema.extend({
  job: jobSummarySchema.extend({ summary: z.string().nullable() }),
});

// The user can only set saved or skipped; new and applied are set by the system.
export const patchMatchSchema = z
  .object({
    vote: z.union([z.literal(1), z.literal(-1)]).nullable(),
    state: z.enum(['saved', 'skipped']),
  })
  .partial()
  .refine((v) => v.vote !== undefined || v.state !== undefined, 'Give a vote or a state');
export type PatchMatch = z.infer<typeof patchMatchSchema>;
