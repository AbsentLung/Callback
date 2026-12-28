import { z } from 'zod';
import { dateSchema, idSchema, patchOf } from './common.js';
import { degreeSchema, disabilitySchema, genderSchema, raceSchema, veteranSchema } from './enums.js';
import { locationSchema } from './picklists.js';

// Every field is nullable: null means not answered yet.
export const userQuestionsSchema = z.object({
  workAuthorized: z.boolean().nullable(),
  needsSponsorship: z.boolean().nullable(),
  desiredSalary: z.number().int().min(0).nullable(),
  startDate: dateSchema.nullable(),
  noticeDays: z.number().int().min(0).max(365).nullable(),
  willingToRelocate: z.boolean().nullable(),
  canCommute: z.boolean().nullable(),
  gender: genderSchema.nullable(),
  race: raceSchema.nullable(),
  veteran: veteranSchema.nullable(),
  disability: disabilitySchema.nullable(),
});
export type UserQuestions = z.infer<typeof userQuestionsSchema>;

const yearsSchema = z.number().int().min(0).max(60).nullable();

export const userSkillSchema = z.object({ skillId: idSchema, name: z.string(), years: yearsSchema });
export type UserSkill = z.infer<typeof userSkillSchema>;

// Add by picking an existing skill, or by typing a new name.
export const addUserSkillSchema = z.union([
  z.object({ skillId: idSchema, years: yearsSchema }),
  z.object({ name: z.string().trim().min(1).max(100), years: yearsSchema }),
]);
export type AddUserSkill = z.infer<typeof addUserSkillSchema>;

const workHistoryFields = z.object({
  company: z.string().trim().min(1).max(200),
  title: z.string().trim().min(1).max(200),
  startDate: dateSchema,
  endDate: dateSchema.nullable(),
});
export const createWorkHistorySchema = workHistoryFields;
export const patchWorkHistorySchema = patchOf(workHistoryFields);
export const workHistorySchema = workHistoryFields.extend({ id: idSchema });
export type WorkHistory = z.infer<typeof workHistorySchema>;

const educationFields = z.object({
  school: z.string().trim().min(1).max(200),
  degree: degreeSchema,
  fieldOfStudy: z.string().trim().max(200).nullable(),
  startDate: dateSchema.nullable(),
  endDate: dateSchema.nullable(),
  gpa: z.number().min(0).max(5).nullable(),
});
export const createEducationSchema = educationFields;
export const patchEducationSchema = patchOf(educationFields);
export const educationSchema = educationFields.extend({ id: idSchema });
export type Education = z.infer<typeof educationSchema>;

export const resumeBasicsSchema = z.object({
  fullName: z.string().nullable(),
  email: z.email().nullable(),
  phone: z.string().nullable(),
  linkedinUrl: z.url().nullable(),
  githubUrl: z.url().nullable(),
});
export type ResumeBasics = z.infer<typeof resumeBasicsSchema>;
export const parsedSkillSchema = z.object({ name: z.string().trim().min(1), years: yearsSchema });

// POST /me/resume/parse: proposals only; the client confirms each one.
export const resumeParseResultSchema = z.object({
  basics: resumeBasicsSchema,
  skills: z.array(parsedSkillSchema),
  workHistory: z.array(createWorkHistorySchema),
  education: z.array(createEducationSchema),
  // LinkedIn import only: the home location when the place matches exactly one location, else null.
  homeLocation: locationSchema.nullable().optional(),
  // Entries the model got wrong and were left out, so the UI can say so.
  dropped: z.number().int().min(0),
  // The resume was longer than the model can take, so the end wasn't read.
  truncated: z.boolean(),
});
export type ResumeParseResult = z.infer<typeof resumeParseResultSchema>;
