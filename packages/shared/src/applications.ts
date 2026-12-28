import { z } from 'zod';
import { cursorQuerySchema, idSchema, pageSchema, timestampSchema } from './common.js';
import {
  applicationStatusSchema,
  applyModeSchema,
  applyStepSchema,
  autopilotSchema,
  confidenceSchema,
  draftSourceSchema,
  handoffSchema,
  workSetupSchema,
} from './enums.js';

export const applyRequestSchema = z.object({ mode: applyModeSchema.optional() });

export const applicationListItemSchema = z.object({
  id: idSchema,
  title: z.string(),
  companyName: z.string(),
  mode: applyModeSchema,
  handoff: handoffSchema.nullable(),
  appliedAt: timestampSchema.nullable(),
  location: z.string().nullable(),
  salaryMin: z.number().int().nullable(),
  salaryMax: z.number().int().nullable(),
  // Drafts with no answer: "New questions (n)" on a Needs you row.
  // Blank required drafts only; a blank optional one doesn't block approve.
  unansweredDrafts: z.number().int().nonnegative(),
  // Optional until Core returns them. error: why an ended attempt stopped, e.g. "It didn't" on an unclear one.
  status: applicationStatusSchema.optional(),
  error: z.string().nullable().optional(),
});
export type ApplicationListItem = z.infer<typeof applicationListItemSchema>;

// needsYou = attempts not yet submitted (appliedAt null) and not dismissed; applied = submitted, newest first.
export const applicationTabs = ['needsYou', 'applied'] as const;
export const applicationTabSchema = z.enum(applicationTabs);
export type ApplicationTab = z.infer<typeof applicationTabSchema>;

export const applicationsQuerySchema = cursorQuerySchema.extend({
  tab: applicationTabSchema.default('applied'),
  // Case-insensitive match on title or company name; counts ignore it.
  q: z.string().trim().min(1).max(200).optional(),
});

// Counts cover all of the user's applications, whichever tab was asked for.
export const applicationsPageSchema = pageSchema(applicationListItemSchema).extend({
  counts: z.object({
    needsYou: z.number().int().nonnegative(),
    applied: z.number().int().nonnegative(),
  }),
});
export type ApplicationsPage = z.infer<typeof applicationsPageSchema>;

// application_drafts row. A null answer means Apply couldn't draft it: "Needs you".
export const applicationDraftSchema = z.object({
  id: idSchema,
  question: z.string(),
  answer: z.string().nullable(),
  source: draftSourceSchema.nullable(),
  confidence: confidenceSchema.nullable(),
  saveToBank: z.boolean(),
  // As the form marks it; approve refuses a blank required answer.
  required: z.boolean(),
});
export type ApplicationDraft = z.infer<typeof applicationDraftSchema>;

export const applicationDetailSchema = applicationListItemSchema.extend({
  matchId: idSchema,
  url: z.url(),
  workSetup: workSetupSchema,
  summary: z.string().nullable(),
  hasCoverLetter: z.boolean(),
  // Original filename of the resume sent (or to be sent).
  resumeName: z.string().nullable(),
  // Submitted applications to the same company (by companyId) within the user's cap window.
  capUsed: z.number().int().nonnegative(),
  answers: z.array(z.object({ id: idSchema, question: z.string(), answer: z.string() })),
  // Empty once appliedAt is set; answers then holds what was sent.
  drafts: z.array(applicationDraftSchema),
});
export type ApplicationDetail = z.infer<typeof applicationDetailSchema>;

// Save for later. A blank answer is stored as null ("Needs you"). Returns the updated draft.
export const patchApplicationDraftSchema = z
  .object({ answer: z.string().max(10000).optional(), saveToBank: z.boolean().optional() })
  .refine((body) => body.answer !== undefined || body.saveToBank !== undefined, {
    message: 'Send answer or saveToBank',
  });
export type PatchApplicationDraft = z.infer<typeof patchApplicationDraftSchema>;

// Review mode: the user may edit drafts before approving, and choose which go into the answer bank.
export const approveApplicationSchema = z.object({
  answers: z.array(
    z.object({ question: z.string(), answer: z.string().max(10000), saveToBank: z.boolean() }),
  ),
});

// POST /applications/:id/resolve: the user says whether an unclear attempt was actually submitted.
export const resolveApplicationSchema = z.object({ submitted: z.boolean() });
export type ResolveApplication = z.infer<typeof resolveApplicationSchema>;

// GET /internal/applications/:id: what the Apply worker needs to start an attempt.
export const applyTargetSchema = z.object({
  mode: applyModeSchema,
  url: z.url(),
  resumeKey: z.string().min(1),
  // The file name the user uploaded; the key itself is a UUID, which an employer shouldn't see.
  resumeName: z.string().max(255).nullable(),
  autopilot: autopilotSchema,
  // Where the job was fetched from (e.g. "Greenhouse") and its id there, so Apply can use the ATS's API.
  source: z.string(),
  externalId: z.string(),
  // Null when the company has no board, or more than one, on that source.
  boardToken: z.string().nullable(),
  // This attempt's cover letter, if the user uploaded one; the name is the one they uploaded.
  coverLetterKey: z.string().min(1).nullable(),
  coverLetterName: z.string().max(255).nullable(),
});
export type ApplyTarget = z.infer<typeof applyTargetSchema>;

// GET /internal/applications/:id/answers: what the user approved in review, from application_answers.
export const approvedAnswersResponseSchema = z.object({
  appliedAt: timestampSchema.nullable(),
  answers: z.array(z.object({ question: z.string(), answer: z.string() })),
});
export type ApprovedAnswers = z.infer<typeof approvedAnswersResponseSchema>;

export const draftAnswersRequestSchema = z.object({
  questions: z.array(z.object({
    question: z.string().trim().min(1).max(2000),
    // A select or radio question: the draft must be one of these.
    options: z.array(z.string().max(500)).max(200).optional(),
    // As the form marks it; left out means optional.
    required: z.boolean().optional(),
  })).min(1).max(100),
});
// A null answer (with null source and low confidence) means Core couldn't draft it: "Needs you".
export const draftAnswersResponseSchema = z.object({
  answers: z.array(
    z.object({
      question: z.string(),
      answer: z.string().nullable(),
      source: draftSourceSchema.nullable(),
      confidence: confidenceSchema,
    }),
  ),
});
export type DraftAnswersResponse = z.infer<typeof draftAnswersResponseSchema>;

// Sent by Apply to /internal/.../progress and relayed to the client over SSE.
export const progressEventSchema = z.object({
  step: applyStepSchema,
  message: z.string().max(1000),
  at: timestampSchema,
});
export type ProgressEvent = z.infer<typeof progressEventSchema>;

// GET /applications/:id/events (SSE): `event: progress` carries a ProgressEvent; `event: ended` is sent
// once, however the attempt ended (result, cancel, dismiss, failed queue send), and then the stream closes.
export const endedEventSchema = z.object({ at: timestampSchema });
export type EndedEvent = z.infer<typeof endedEventSchema>;
export type ApplicationEvent =
  | { event: 'progress'; data: ProgressEvent }
  | { event: 'ended'; data: EndedEvent };

export const applyResultSchema = z.discriminatedUnion('outcome', [
  z.object({ outcome: z.literal('submitted'), appliedAt: timestampSchema }),
  z.object({ outcome: z.literal('failed'), error: z.string().max(2000) }),
  z.object({ outcome: z.literal('handoff'), handoff: handoffSchema }),
  // Submit was clicked, but no confirmation showed: it may have gone through. Stored as the unclear handoff.
  z.object({ outcome: z.literal('unclear'), reason: z.string().max(2000) }),
  // Mode A: drafts are recorded and the user reviews them in the app.
  z.object({ outcome: z.literal('awaitingApproval') }),
  // Stopped before the final Submit (dev dry-run flag): ends the attempt so it doesn't block the company.
  z.object({ outcome: z.literal('dryRun') }),
]);
export type ApplyResult = z.infer<typeof applyResultSchema>;
