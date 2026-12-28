import { z } from 'zod';
import { idSchema, patchOf, timestampSchema } from './common.js';
import { applyModeSchema, autopilotSchema, planSchema } from './enums.js';
import { locationSchema } from './picklists.js';

const editableMe = z.object({
  email: z.email(),
  fullName: z.string().trim().min(1).max(200),
  phone: z.string().trim().max(40).nullable(),
  homeLocationId: idSchema.nullable(),
  postalCode: z.string().trim().max(20).nullable(),
  linkedinUrl: z.url().nullable(),
  githubUrl: z.url().nullable(),
  companyCapMax: z.number().int().min(1).max(100),
  companyCapDays: z.number().int().min(1).max(3650),
  defaultMode: applyModeSchema,
  autopilot: autopilotSchema,
  skipCoverLetter: z.boolean(),
});

export const meSchema = editableMe.extend({
  id: idSchema,
  plan: planSchema,
  hasResume: z.boolean(),
});
export type Me = z.infer<typeof meSchema>;

// What GET/PATCH /me and PUT /me/resume return. Kept apart from meSchema until Core switches; then merge them.
export const meViewSchema = meSchema.extend({
  homeLocation: locationSchema.nullable(),
  resumeName: z.string().nullable(),
  resumeUploadedAt: timestampSchema.nullable(),
  // Null until first-launch setup is finished or skipped. Optional until Core returns it.
  onboardedAt: timestampSchema.nullable().optional(),
});
export type MeView = z.infer<typeof meViewSchema>;

// onboarded: true ends first-launch setup; Core sets onboardedAt to now.
export const patchMeSchema = patchOf(editableMe.extend({ onboarded: z.literal(true) }));
export type PatchMe = z.infer<typeof patchMeSchema>;
