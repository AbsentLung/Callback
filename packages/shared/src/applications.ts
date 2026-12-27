import { z } from 'zod';
import { cursorQuerySchema, idSchema, pageSchema, timestampSchema } from './common.js';
import { applyModeSchema, autopilotSchema, handoffSchema, workSetupSchema } from './enums.js';

export const applyRequestSchema = z.object({ mode: applyModeSchema.optional() });

export const applicationListItemSchema = z.object({
  id: idSchema,
  title: z.string(),
  companyName: z.string(),
  mode: applyModeSchema,
  handoff: handoffSchema.nullable(),
  appliedAt: timestampSchema.nullable(),
});
export type ApplicationListItem = z.infer<typeof applicationListItemSchema>;

// needsYou = attempts not yet submitted (appliedAt null); applied = submitted, newest first.
export const applicationTabs = ['needsYou', 'applied'] as const;
export const applicationTabSchema = z.enum(applicationTabs);
export type ApplicationTab = z.infer<typeof applicationTabSchema>;

export const applicationsQuerySchema = cursorQuerySchema.extend({
  tab: applicationTabSchema.default('applied'),
});

// Counts cover all of the user's applications, whichever tab was asked for.
export const applicationsPageSchema = pageSchema(applicationListItemSchema).extend({
  counts: z.object({
    needsYou: z.number().int().nonnegative(),
    applied: z.number().int().nonnegative(),
  }),
});
export type ApplicationsPage = z.infer<typeof applicationsPageSchema>;

export const applicationDetailSchema = applicationListItemSchema.extend({
  matchId: idSchema,
  url: z.url(),
  workSetup: workSetupSchema,
  salaryMin: z.number().int().nullable(),
  salaryMax: z.number().int().nullable(),
  location: z.string().nullable(),
  summary: z.string().nullable(),
  hasCoverLetter: z.boolean(),
  answers: z.array(z.object({ id: idSchema, question: z.string(), answer: z.string() })),
});
export type ApplicationDetail = z.infer<typeof applicationDetailSchema>;

// Review mode: the user may edit drafts before approving, and choose which go into the answer bank.
export const approveApplicationSchema = z.object({
  answers: z.array(
    z.object({ question: z.string(), answer: z.string().max(10000), saveToBank: z.boolean() }),
  ),
});

// GET /internal/applications/:id: what the Apply worker needs to start an attempt.
export const applyTargetSchema = z.object({
  mode: applyModeSchema,
  url: z.url(),
  resumeKey: z.string().min(1),
  // The file name the user uploaded; the key itself is a UUID, which an employer shouldn't see.
  resumeName: z.string().max(255).nullable(),
  autopilot: autopilotSchema,
});
export type ApplyTarget = z.infer<typeof applyTargetSchema>;

// GET /internal/applications/:id/answers: what the user approved in review, from application_answers.
export const approvedAnswersResponseSchema = z.object({
  appliedAt: timestampSchema.nullable(),
  answers: z.array(z.object({ question: z.string(), answer: z.string() })),
});
export type ApprovedAnswers = z.infer<typeof approvedAnswersResponseSchema>;

export const confidenceSchema = z.enum(['high', 'medium', 'low']);

export const draftAnswersRequestSchema = z.object({
  questions: z.array(z.object({
    question: z.string().trim().min(1).max(2000),
    // A select or radio question: the draft must be one of these.
    options: z.array(z.string().max(500)).max(200).optional(),
  })).min(1).max(100),
});
export const draftAnswersResponseSchema = z.object({
  answers: z.array(
    z.object({
      question: z.string(),
      answer: z.string(),
      source: z.enum(['answerBank', 'llm']),
      confidence: confidenceSchema,
    }),
  ),
});
export type DraftAnswersResponse = z.infer<typeof draftAnswersResponseSchema>;

// Sent by Apply to /internal/.../progress and relayed to the client over SSE.
export const progressEventSchema = z.object({
  step: z.string().trim().min(1).max(100),
  message: z.string().max(1000),
  at: timestampSchema,
});
export type ProgressEvent = z.infer<typeof progressEventSchema>;

export const applyResultSchema = z.discriminatedUnion('outcome', [
  z.object({ outcome: z.literal('submitted'), appliedAt: timestampSchema }),
  z.object({ outcome: z.literal('failed'), error: z.string().max(2000) }),
  z.object({ outcome: z.literal('handoff'), handoff: handoffSchema }),
  // Mode A: drafts are recorded and the user reviews them in the app.
  z.object({ outcome: z.literal('awaitingApproval') }),
]);
export type ApplyResult = z.infer<typeof applyResultSchema>;
